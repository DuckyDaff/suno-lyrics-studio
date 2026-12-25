// api/google.js — signing in with a Google account.
//   GET            → { ok, on, email }: is it possible here, and which Google account is connected to the one who asks
//   POST (JSON)    → { ok, url }: where to choose a Google account. Signed in: to connect it; not signed in: to sign in with it
//   POST (a form)  → Google sends the browser back here with who it is
//   DELETE         → takes the Google account off
const crypto = require('crypto');
const { canSave, verifyToken, bearer, SITE } = require('./_vault.js');
const { CLIENT_ID, begin, finish, disconnect, userBy } = require('./_google.js');
const { session } = require('./auth.js');

// Google's page posts the answer, and a browser sends only a SameSite=None cookie with a form from another site
const brought = req => /(?:^|;\s*)__Host-google=([A-Za-z0-9_-]{43})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
const cookie = (value, age) => `__Host-google=${value}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=None`;

async function back(req, res, on) {
  const one = k => (typeof req.body?.[k] === 'string' ? req.body[k] : '');
  const nonce = brought(req);
  res.setHeader('Set-Cookie', cookie('', 0));
  res.setHeader('Referrer-Policy', 'no-referrer');
  let result = 'google_linked';
  try {
    if (!on) throw Object.assign(new Error('off'), { code: 'google_off' });
    const { user } = await finish({ state: one('state'), card: one('id_token'), error: one('error'), nonce });
    if (user) {
      const me = { suno_token: session(user), suno_username: user.username, suno_role: user.role }, key = crypto.randomBytes(16).toString('base64');
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Security-Policy', `default-src 'none'; script-src 'nonce-${key}'; base-uri 'none'; frame-ancestors 'none'`);
      // the sign-in is kept where src/lib/auth.js keeps it
      return res.status(200).end(`<!doctype html><meta charset="utf-8"><title>MeloDraft</title><script nonce="${key}">const me=${JSON.stringify(me).replace(/</g, '\\u003c')};for(const k in me)localStorage.setItem(k,me[k]);location.replace('/')</script>`);
    }
  } catch (e) {
    result = String(e?.code || '').startsWith('google_') ? e.code : 'google_down';
    console.error('google: back', e?.name, result);
  }
  res.setHeader('Location', `/?google=${result}`);
  return res.status(303).end();
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  // Google sends the browser back to the site's own address, so it has to start there too
  const on = canSave() && !!CLIENT_ID && `https://${req.headers.host}` === SITE, type = req.headers['content-type'] || '';
  if (req.method === 'POST' && /^application\/x-www-form-urlencoded/i.test(type)) return back(req, res, on);

  res.setHeader('Content-Type', 'application/json');
  const json = (status, obj) => res.status(status).end(JSON.stringify(obj));
  if (!on) return req.method === 'GET' ? json(200, { ok: true, on: false }) : json(503, { ok: false, error: 'google_off' });

  let who = null;
  if (bearer(req) || req.method === 'DELETE') {
    try { who = verifyToken(bearer(req)); } catch { return json(401, { ok: false, error: 'unauthorized' }); }
    if (!['admin', 'user'].includes(who.role)) return json(403, { ok: false, error: 'admin_only' });
  }
  try {
    const me = who && await userBy(who.username);
    // a sign-in from before this account was made belongs to a deleted user who had the same name
    if (me && who.iat < Math.floor(me.createdAt / 1000)) return json(401, { ok: false, error: 'unauthorized' });
    if (req.method === 'GET') return json(200, { ok: true, on: true, email: me?.google?.email || '' });
    if (req.method === 'POST') {
      if (!/^application\/json/i.test(type)) return json(415, { ok: false, error: 'google_refused' });
      const { url, nonce } = await begin(who ? who.username : '', brought(req));
      res.setHeader('Set-Cookie', cookie(nonce, 600));
      return json(200, { ok: true, url });
    }
    if (req.method === 'DELETE') { await disconnect(who.username); return json(200, { ok: true, on: true, email: '' }); }
    return json(405, { ok: false, error: 'method' });
  } catch (e) {
    console.error('google:', req.method, e?.name, e?.message === 'no_store' ? 'no_store' : '');
    return json(503, { ok: false, error: e?.message === 'no_store' ? 'no_store' : 'google_down' });
  }
};
