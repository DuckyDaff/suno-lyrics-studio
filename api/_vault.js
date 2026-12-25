// api/_vault.js — small secrets of the site in Redis, encrypted (AES-256-GCM, with a key made from JWT_SECRET that is not in Redis).
const crypto = require('crypto');

/** the site's own address, where Suno and Google send the browser back to */
const SITE = 'https://suno-lyrics-studio-five.vercel.app';

async function kv(...cmd) {
  const url = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/[/]+$/, '');
  const tok = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !tok) throw new Error('no_store');
  const r = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd) });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}

/** without a real server secret there is nothing to encrypt with, so nothing is saved */
const canSave = () => !!process.env.JWT_SECRET && process.env.JWT_SECRET !== 'change-me';
/** what: the name of the secret; each one has an encryption key of its own */
const boxKey = what => Buffer.from(crypto.hkdfSync('sha256', process.env.JWT_SECRET, 'melodraft', what, 32));
function seal(what, text) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', boxKey(what), iv);
  const ct = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), ct].map(b => b.toString('base64url')).join('.');
}
function unseal(what, box) {
  const [iv, tag, ct] = String(box).split('.').map(x => Buffer.from(x, 'base64url'));
  const d = crypto.createDecipheriv('aes-256-gcm', boxKey(what), iv, { authTagLength: 16 });
  d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]).toString('utf8');
}

/** who is asking, from our own sign-in token; throws when it is not valid */
function verifyToken(token) {
  const parts = (token || '').split('.');
  if (parts.length !== 3) throw new Error('malformed');
  const [h, p, s] = parts;
  const expected = crypto.createHmac('sha256', process.env.JWT_SECRET).update(`${h}.${p}`).digest('base64url');
  if (s.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected))) throw new Error('invalid');
  const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
  if (payload.exp && Math.floor(Date.now() / 1000) > payload.exp) throw new Error('expired');
  return payload;
}
const bearer = req => (req.headers.authorization || '').replace(/^Bearer\s+/i, '');

module.exports = { SITE, kv, canSave, seal, unseal, verifyToken, bearer };
