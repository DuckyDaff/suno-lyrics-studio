// api/_google.js — signing in with a Google account (OpenID Connect). Google sends the browser back with a signed card that says who
// it is. It is checked with Google's public keys and the public client id, so there is no secret to keep.
//   google:<sub>  → the user it belongs to; and in the user's own record google: { sub, email, at }. Both have to agree.
const crypto = require('crypto');
const { kv, SITE } = require('./_vault.js');

const CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const SIGN_IN = 'https://accounts.google.com/o/oauth2/v2/auth', CERTS = 'https://www.googleapis.com/oauth2/v3/certs';
const START = 'system:google_start:', LINK = 'google:';

const hash = x => crypto.createHash('sha256').update(x).digest('base64url');
const random = () => crypto.randomBytes(32).toString('base64url');
const fail = code => Object.assign(new Error(code), { code });

/**
 * username: who is signed in and wants to connect a Google account; none: signing in → { url, nonce: what the browser must bring back }.
 * nonce: what this browser already has from a moment ago, so a second press of the button does not spoil the first
 */
async function begin(username = '', nonce = random()) {
  const state = random();
  await kv('SET', START + hash(state), JSON.stringify({ nonce: hash(nonce), username }), 'EX', 600);
  const q = new URLSearchParams({ client_id: CLIENT_ID, redirect_uri: `${SITE}/api/google`, response_type: 'id_token', response_mode: 'form_post', scope: 'openid email', state, nonce: hash(nonce), prompt: 'select_account' });
  return { url: `${SIGN_IN}?${q}`, nonce };
}

let keys = { at: 0, until: 0, list: [] };
async function keyOf(kid) {
  const find = () => keys.list.find(k => k.kid === kid);
  // Google changes its keys: a new one may come before the time that the list said
  if (Date.now() > keys.until || (!find() && Date.now() > keys.at + 60e3)) {
    let r, list;
    try { r = await fetch(CERTS, { signal: AbortSignal.timeout(8000) }); list = r.ok && (await r.json()).keys; } catch { /* no answer */ }
    if (!Array.isArray(list)) throw fail('google_down');
    const age = Math.min(+/max-age=(\d+)/.exec(r.headers.get('cache-control') || '')?.[1] || 3600, 86400);
    keys = { at: Date.now(), until: Date.now() + age * 1000, list };
  }
  return find();
}
/** the card → { sub, email, … }, only when Google signed it, for this site and for this very sign-in */
async function readCard(card, nonce) {
  const [h, p, s, more] = String(card || '').split('.');
  let head, who;
  try { [head, who] = [h, p].map(x => JSON.parse(Buffer.from(x, 'base64url').toString())); } catch { throw fail('google_refused'); }
  const jwk = head?.alg === 'RS256' && typeof head.kid === 'string' && more === undefined ? await keyOf(head.kid) : null;
  if (!jwk || !crypto.verify('RSA-SHA256', Buffer.from(`${h}.${p}`), crypto.createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(s || '', 'base64url'))) throw fail('google_refused');
  const now = Date.now() / 1000;
  const ok = ['https://accounts.google.com', 'accounts.google.com'].includes(who.iss) && who.aud === CLIENT_ID && [undefined, CLIENT_ID].includes(who.azp)
    && who.exp > now - 60 && who.iat < now + 300 && !!nonce && who.nonce === nonce && typeof who.sub === 'string' && /^[\x21-\x7e]{1,255}$/.test(who.sub);
  if (!ok) throw fail('google_refused');
  return who;
}

const keyFor = name => `user:${String(name).toLowerCase()}`;
const userBy = async name => { const raw = name && await kv('GET', keyFor(name)); return raw ? JSON.parse(raw) : null; };
/**
 * a sign-in from before this account was made belongs to a deleted user who had the same name. Not for the admin: that name is kept for
 * the owner (ADMIN_USERNAME), whose account was once made again, and whose older sign-ins have no end and open all the rest of the site
 */
const stale = (who, me) => !(who.role === 'admin' && me.role === 'admin') && who.iat < Math.floor(me.createdAt / 1000);

async function connect(name, who) {
  const user = await userBy(name), had = await kv('GET', LINK + who.sub);
  if (!user) throw fail('google_expired');
  if (had && had !== name.toLowerCase() && (await userBy(had))?.google?.sub === who.sub) throw fail('google_taken');
  const next = { ...user, google: { sub: who.sub, email: String(who.email || ''), at: Date.now() } };
  // this one first: alone it opens nothing, so when the second write fails it can simply be tried again
  await kv('SET', LINK + who.sub, name.toLowerCase());
  if (await kv('SET', keyFor(name), JSON.stringify(next), 'XX') !== 'OK') throw fail('google_expired');
  if (user.google && user.google.sub !== who.sub) await kv('DEL', LINK + user.google.sub);
  return next;
}
async function disconnect(name) {
  const user = await userBy(name);
  if (!user?.google) return;
  // null and not nothing: the owner took it off, so the same address does not bring it back by itself
  await kv('SET', keyFor(name), JSON.stringify({ ...user, google: null }), 'XX');
  await kv('DEL', LINK + user.google.sub);
}
/** whose Google account is it */
async function userOf(who) {
  const user = await userBy(await kv('GET', LINK + who.sub));
  if (user?.google?.sub === who.sub) return user;
  // the site's owner, the first time: the address they signed up with, when Google itself answers for that address
  const owner = await userBy(process.env.ADMIN_USERNAME), mail = String(who.email || '').toLowerCase();
  const sure = who.email_verified === true && (mail.endsWith('@gmail.com') || !!who.hd);
  if (owner?.role === 'admin' && owner.google === undefined && sure && owner.email === mail) return connect(owner.username, who);
  throw fail('google_unknown');
}

/** the browser is back from Google → { user } who signed in, or { linked: true } */
async function finish({ state, card, error, nonce }) {
  const raw = state ? await kv('GETDEL', START + hash(state)) : null;
  if (!raw) throw fail('google_expired');
  const start = JSON.parse(raw);
  // it must be the same browser that pressed the button
  if (!nonce || hash(nonce) !== start.nonce) throw fail('google_expired');
  if (error) throw fail(error === 'access_denied' ? 'google_denied' : 'google_refused');
  const who = await readCard(card, start.nonce);
  if (!start.username) return { user: await userOf(who) };
  await connect(start.username, who);
  return { linked: true };
}

module.exports = { CLIENT_ID, begin, finish, disconnect, userBy, stale };
