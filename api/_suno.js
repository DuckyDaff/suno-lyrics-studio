// api/_suno.js — the site's connection to the owner's Suno account, through Suno's own MCP server.
// The owner signs in on Suno's page; the site gets a token that can only look (no credits:spend), and
// keeps it encrypted in Redis. It is used to read which model versions the account has.
const crypto = require('crypto');
const mcp = require('@modelcontextprotocol/client');
const { kv, canSave, seal, unseal } = require('./_vault.js');

const SERVER = 'https://api.suno.com/mcp';
const SITE = 'https://suno-lyrics-studio-five.vercel.app';
// who we are, for Suno: the address of a public description of the site (public/suno-client.json)
const CLIENT = { client_id: `${SITE}/suno-client.json` };
const REDIRECT = `${SITE}/api/suno-callback`;
const SCOPE = 'api:v0 profile:read offline_access';

const LINK = 'system:suno_link', BOX = 'suno-link-v1';          // the tokens
const START = 'system:suno_start:', START_BOX = 'suno-start-v1'; // a sign-in on its way
const MODELS = 'system:suno_models';                             // what the account has, as last seen
const FRESH = 6 * 3600e3;

const hash = x => crypto.createHash('sha256').update(x).digest('base64url');
const fail = code => Object.assign(new Error(code), { code });
const fetchFn = (url, init = {}) => fetch(url, { ...init, signal: init.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(12000)]) : AbortSignal.timeout(12000) });

/** Suno's sign-in server, as Suno's MCP server names it */
async function signInServer() {
  const { authorizationServerUrl: url, authorizationServerMetadata: metadata, resourceMetadata } = await mcp.discoverOAuthServerInfo(SERVER, { fetchFn });
  const ours = u => { try { const x = new URL(u); return x.protocol === 'https:' && x.hostname.endsWith('.suno.com'); } catch { return false; } };
  if (!metadata || ![url, metadata.issuer, metadata.authorization_endpoint, metadata.token_endpoint, metadata.revocation_endpoint || url].every(ours)) throw fail('suno_down');
  return { url, metadata, resource: resourceMetadata?.resource || SERVER };
}

/* ── connecting ── */
/** → { url: where to send the browser, nonce: what the browser must bring back } */
async function begin(username) {
  if (!canSave()) throw fail('no_secret');
  const as = await signInServer(), state = crypto.randomBytes(32).toString('base64url'), nonce = crypto.randomBytes(32).toString('base64url');
  const { authorizationUrl, codeVerifier } = await mcp.startAuthorization(as.url, { metadata: as.metadata, clientInformation: CLIENT, redirectUrl: REDIRECT, scope: SCOPE, state, resource: as.resource });
  await kv('SET', START + hash(state), seal(START_BOX, JSON.stringify({ verifier: codeVerifier, nonce: hash(nonce), issuer: as.metadata.issuer, username })), 'EX', 600);
  return { url: authorizationUrl.href, nonce };
}
/** the browser is back from Suno */
async function finish({ state, code, iss, error, nonce }) {
  if (!canSave()) throw fail('no_secret');
  const raw = state ? await kv('GETDEL', START + hash(state)) : null;
  if (!raw) throw fail('suno_expired');
  const start = JSON.parse(unseal(START_BOX, raw));
  // it must be the same browser that pressed the button
  if (!nonce || hash(nonce) !== start.nonce) throw fail('suno_expired');
  if (error) throw fail(error === 'access_denied' ? 'suno_denied' : 'suno_refused');
  if (!code) throw fail('suno_refused');
  const as = await signInServer();
  if (as.metadata.issuer !== start.issuer) throw fail('suno_refused');
  let t;
  try { t = await mcp.exchangeAuthorization(as.url, { metadata: as.metadata, clientInformation: CLIENT, authorizationCode: code, iss, codeVerifier: start.verifier, redirectUri: REDIRECT, resource: as.resource, fetchFn }); }
  catch (e) { log('exchange', e); throw fail(refused(e) ? 'suno_refused' : 'suno_down'); }
  await keep(t, as.metadata.issuer, Date.now());
  // the list we had stays until there is a new one, and that is asked for right away
  const had = await kv('GET', MODELS).catch(() => null);
  if (had) await kv('SET', MODELS, JSON.stringify({ ...JSON.parse(had), at: 0 }));
  await kv('DEL', MODELS + ':try', MODELS + ':why');
}
const refused = e => mcp.OAuthError.isInstance(e) || e instanceof mcp.IssuerMismatchError;
/** (never a token or a code: only what kind of failure it was) */
const log = (what, e) => console.error('suno:', what, e?.name, e?.code || e?.status || '', String(e?.message || '').replace(/[A-Za-z0-9_\-.]{24,}/g, '…').slice(0, 160));

const keep = (t, issuer, since, ...how) => kv('SET', LINK, seal(BOX, JSON.stringify({ access: t.access_token, refresh: t.refresh_token || '', until: Date.now() + (t.expires_in || 3600) * 1000, issuer, since })), ...how);
async function link(read = 'GET') {
  const raw = canSave() ? await kv(read, LINK) : null;
  if (!raw) return null;
  try { return JSON.parse(unseal(BOX, raw)); } catch (e) { log('the saved connection cannot be opened', e); return null; }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** tell Suno that these tokens are not needed any more → did it agree */
async function revoke({ access, refresh, issuer }) {
  try {
    const { metadata } = await signInServer();
    if (metadata.issuer !== issuer || !metadata.revocation_endpoint) return false;
    let done = true;
    for (const [token, hint] of [[access, 'access_token'], [refresh, 'refresh_token']]) if (token) {
      const r = await fetchFn(metadata.revocation_endpoint, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token, token_type_hint: hint, client_id: CLIENT.client_id }) });
      done = r.ok;                          // the refresh token, which is the last one, is the one that matters
      if (!r.ok) console.error('suno: revoke', hint, r.status);
    }
    return done;
  } catch (e) { log('revoke', e); return false; }
}
/** the renewed token is kept only if nobody disconnected meanwhile; the old one is used up, so a hiccup of Redis is tried again */
async function keepRenewed(t, l) {
  for (const wait of [200, 800, 0]) {
    let r;
    try { r = await keep(t, l.issuer, l.since, 'XX'); } catch (e) { log('keep', e); if (wait) await sleep(wait); continue; }
    if (r === 'OK') return;
    await revoke({ access: t.access_token, refresh: t.refresh_token, issuer: l.issuer });
    throw fail('suno_off');
  }
}

/** a token that works now; force: the one we have was refused */
async function accessToken(force = '') {
  for (let i = 0; i < 12; i++) {
    const l = await link();
    if (!l) throw fail('suno_off');
    if (l.until > Date.now() + 60e3 && l.access !== force) return l.access;
    if (!l.refresh) throw fail('suno_again');
    // a refresh token may work only once, so one request renews it and the others wait
    const me = crypto.randomUUID();
    if (await kv('SET', LINK + ':lock', me, 'NX', 'EX', 40) !== 'OK') { await sleep(700); continue; }
    try {
      const now = await link();
      if (!now) throw fail('suno_off');
      if (now.refresh !== l.refresh) continue;
      const as = await signInServer();
      if (as.metadata.issuer !== l.issuer) throw fail('suno_again');
      let t;
      try { t = await mcp.refreshAuthorization(as.url, { metadata: as.metadata, clientInformation: CLIENT, refreshToken: l.refresh, resource: as.resource, fetchFn }); }
      catch (e) { log('refresh', e); throw fail(refused(e) && ['invalid_grant', 'invalid_client', 'unauthorized_client'].includes(e.code) ? 'suno_again' : 'suno_down'); }
      await keepRenewed(t, l);
      return t.access_token;
    } finally { if (await kv('GET', LINK + ':lock').catch(() => '') === me) await kv('DEL', LINK + ':lock').catch(() => {}); }
  }
  throw fail('suno_down');
}

/* ── asking ── */
/** fn(client) with a connection to Suno's MCP server */
async function withSuno(fn) {
  let token = await accessToken(), renewed = false;
  const client = new mcp.Client({ name: 'MeloDraft', version: '2.0.0' }, { versionNegotiation: { mode: 'auto' } });
  const transport = new mcp.StreamableHTTPClientTransport(new URL(SERVER), {
    fetch: fetchFn,
    authProvider: { token: async () => token, onUnauthorized: async () => { if (renewed) throw fail('suno_again'); renewed = true; token = await accessToken(token); } },
  });
  try { await client.connect(transport, { timeout: 12000 }); return await fn(client); }
  finally { await transport.terminateSession?.().catch(() => {}); await client.close().catch(() => {}); }
}
const answer = r => {
  const text = (r.content || []).find(c => c.type === 'text')?.text;
  if (r.isError) { log('tool', new Error(text)); throw fail('suno_down'); }
  return r.structuredContent || JSON.parse(text || '{}');
};
const between = (n, a, b) => (Number.isInteger(n) && n >= a && n <= b ? n : 0);

/** what the account has now → { list: ['v6.1', …], style, lyrics, plan, credits, at } */
async function look() {
  return withSuno(async client => {
    const use = answer(await client.callTool({ name: 'account-usage', arguments: {} }, { timeout: 12000 }));
    const list = [...new Set((Array.isArray(use.allowed_models) ? use.allowed_models : []).filter(m => typeof m === 'string' && /^v\d{1,2}(\.\d{1,2})?(-[a-z0-9]{1,16}){0,2}$/.test(m)))].slice(0, 30);
    if (!list.length) throw fail('suno_empty');
    // how long the style and the lyrics may be is written in the description of the tool that makes songs
    let style = 0, lyrics = 0;
    try {
      const p = (await client.listTools(undefined, { timeout: 12000 })).tools.find(x => x.name === 'audio-create')?.inputSchema?.properties || {};
      style = between(p.style?.maxLength, 100, 20000); lyrics = between(p.lyrics?.maxLength, 1000, 100000);
    } catch (e) { log('limits', e); }
    const a = use.suno_account || {};
    return { list, style, lyrics, plan: String(a.plan?.name || '').slice(0, 40), credits: Number.isFinite(a.credits_remaining) ? a.credits_remaining : null, at: Date.now() };
  });
}

/**
 * The versions as last seen, asked again when they are older than six hours (or now: true).
 * → { connected, models: null | what look() gives, state: '' | why the last try did not work }
 */
async function versions(now = false) {
  const [on, raw, why] = await Promise.all([link(), kv('GET', MODELS), kv('GET', MODELS + ':why')]);
  let models = null;
  try { models = raw ? JSON.parse(raw) : null; } catch { /* asked again */ }
  if (!on) return { connected: false, models, state: '' };
  if (!now && models && Date.now() - models.at < FRESH) return { connected: true, models, state: why === 'suno_again' ? why : '' };
  // one try in ten minutes, also when it fails; the button in Settings does not wait
  if (!now && await kv('SET', MODELS + ':try', '1', 'NX', 'EX', 600) !== 'OK') return { connected: true, models, state: why || '' };
  try {
    models = await look();
    await kv('SET', MODELS, JSON.stringify(models)); await kv('DEL', MODELS + ':why');
    return { connected: true, models, state: '' };
  } catch (e) {
    const state = String(e.code || '').startsWith('suno_') ? e.code : mcp.UnauthorizedError.isInstance(e) ? 'suno_again' : 'suno_down';
    if (!e.code || !String(e.code).startsWith('suno_')) log('look', e);
    // an expired connection does not come back by itself, so that one is remembered until there is a new one
    await kv('SET', MODELS + ':why', state, ...(state === 'suno_again' ? [] : ['EX', 3600])).catch(() => {});
    return { connected: state !== 'suno_off', models, state };
  }
}

/** forget the connection, here and at Suno → did Suno cancel it too */
async function disconnect() {
  const l = await link('GETDEL');
  await kv('DEL', MODELS + ':why', MODELS + ':try');
  return l ? revoke(l) : true;
}

module.exports = { SITE, begin, finish, versions, disconnect };
