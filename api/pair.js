// api/pair.js — signing a device in without a password: it shows a short code, and a device that is already signed in approves it.
//   POST { action: 'start' }               → { ok, code, secret }: the new device shows the code and keeps the secret
//   POST { action: 'check', code, secret } → { ok, wait: true } until it is approved, then the sign-in, once
//   POST { action: 'look', code }          (signed in) → { ok, device }: which device is asking
//   POST { action: 'approve', code }       (signed in) → signs that device in as the one who approves
const crypto = require('crypto');
const { kv, canSave, verifyToken, bearer } = require('./_vault.js');
const { userBy } = require('./_google.js');
const { session } = require('./auth.js');

const SLOT = 'pair:', LIFE = 600, TRIES = 20, STARTS = 20;
const hash = s => crypto.createHash('sha256').update(String(s)).digest('base64url');
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const codeOf = b => { const c = String(b.code ?? '').replace(/[\s-]/g, ''); return /^\d{8}$/.test(c) ? c : ''; };
/** the kind of device and nothing more, from what its browser says */
function deviceOf(ua = '') {
  const what = /iPad/.test(ua) ? 'iPad' : /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  const by = /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Edg/.test(ua) ? 'Edge' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '';
  return [what, by].filter(Boolean).join(', ') || '?';
}
/** no more than `most` of these in ten minutes */
async function many(key, most) {
  const n = await kv('INCR', key);
  if (n === 1) await kv('EXPIRE', key, LIFE);
  return n > most;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');
  const json = (status, obj) => res.status(status).end(JSON.stringify(obj));
  if (req.method !== 'POST' || !/^application\/json/i.test(req.headers['content-type'] || '')) return json(405, { ok: false, error: 'method' });
  if (!canSave()) return json(503, { ok: false, error: 'pair_down' });
  const body = req.body || {}, code = codeOf(body);
  try {
    if (body.action === 'start') {
      const ip = String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || '').split(',')[0].trim();
      if (await many(`${SLOT}ip:${hash(ip)}`, STARTS)) return json(429, { ok: false, error: 'pair_many' });
      const secret = crypto.randomBytes(32).toString('base64url');
      const slot = JSON.stringify({ secret: hash(secret), device: deviceOf(req.headers['user-agent']) });
      for (let i = 0; i < 5; i++) {
        const c = String(crypto.randomInt(1e8)).padStart(8, '0');
        if (await kv('SET', SLOT + c, slot, 'NX', 'EX', LIFE) === 'OK') return json(200, { ok: true, code: c, secret, life: LIFE });
      }
      return json(503, { ok: false, error: 'pair_down' });
    }

    if (body.action === 'check') {
      const raw = code && await kv('GET', SLOT + code), p = raw && JSON.parse(raw);
      if (!p || !same(hash(body.secret), p.secret)) return json(404, { ok: false, error: 'pair_expired' });
      if (!p.user) return json(200, { ok: true, wait: true });
      // it works one time: whoever takes it out is the one who gets in
      if (!await kv('GETDEL', SLOT + code)) return json(404, { ok: false, error: 'pair_expired' });
      const user = await userBy(p.user);
      if (!user) return json(404, { ok: false, error: 'pair_expired' });
      return json(200, { ok: true, token: session(user), username: user.username, role: user.role });
    }

    if (body.action === 'look' || body.action === 'approve') {
      let who;
      try { who = verifyToken(bearer(req)); } catch { return json(401, { ok: false, error: 'unauthorized' }); }
      if (!['admin', 'user'].includes(who.role)) return json(403, { ok: false, error: 'admin_only' });
      const me = await userBy(who.username);
      // a sign-in from before this account was made belongs to a deleted user who had the same name
      if (!me || who.iat < Math.floor(me.createdAt / 1000)) return json(401, { ok: false, error: 'unauthorized' });
      if (await many(`${SLOT}by:${hash(me.username.toLowerCase())}`, TRIES)) return json(429, { ok: false, error: 'pair_many' });
      const raw = code && await kv('GET', SLOT + code), p = raw && JSON.parse(raw);
      if (!p || p.user) return json(404, { ok: false, error: 'pair_unknown' });
      if (body.action === 'look') return json(200, { ok: true, device: p.device });
      if (await kv('SET', SLOT + code, JSON.stringify({ ...p, user: me.username }), 'XX', 'EX', LIFE) !== 'OK') return json(404, { ok: false, error: 'pair_unknown' });
      return json(200, { ok: true, device: p.device });
    }
    return json(400, { ok: false, error: 'method' });
  } catch (e) {
    console.error('pair:', body.action, e?.name);
    return json(503, { ok: false, error: 'pair_down' });
  }
};
module.exports.deviceOf = deviceOf;
