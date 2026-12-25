// api/_key.js — the Anthropic key the site works with: the one saved from Settings, else ANTHROPIC_API_KEY.
// The saved one is kept in Redis encrypted (AES-256-GCM, with a key made from JWT_SECRET that is not in Redis),
// and is only ever read here, on the server.
const crypto = require('crypto');

const SLOT = 'system:anthropic_key';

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
const boxKey = () => Buffer.from(crypto.hkdfSync('sha256', process.env.JWT_SECRET, 'melodraft', 'anthropic-key-v1', 32));
function seal(text) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', boxKey(), iv);
  const ct = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), ct].map(b => b.toString('base64url')).join('.');
}
function unseal(box) {
  const [iv, tag, ct] = String(box).split('.').map(x => Buffer.from(x, 'base64url'));
  const d = crypto.createDecipheriv('aes-256-gcm', boxKey(), iv, { authTagLength: 16 });
  d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]).toString('utf8');
}

let last = null;      // the last one read, for the moments Redis does not answer
/** → { key, source: 'saved' | 'env' | 'none' | 'unread', at }. unread: Redis did not answer, so it is not known which key to use */
async function anthropicKey() {
  let raw = null;
  if (canSave()) {
    try { raw = await kv('GET', SLOT).catch(e => { if (e.message === 'no_store') throw e; return kv('GET', SLOT); }); }
    catch (e) {
      if (e.message !== 'no_store') {
        console.error('key: Redis did not answer,', e.name);
        return last || { key: '', source: 'unread', at: 0 };
      }
    }
  }
  last = null;
  if (raw) {
    // (never the value in the log: only what went wrong. It happens when JWT_SECRET was changed)
    try { const o = JSON.parse(raw); last = { key: unseal(o.box), source: 'saved', at: o.at }; }
    catch (e) { console.error('key: the saved key cannot be opened,', e.name); }
  }
  if (last) return last;
  const env = (process.env.ANTHROPIC_API_KEY || '').trim();
  return { key: env, source: env ? 'env' : 'none', at: 0 };
}
async function saveKey(key) {
  const at = Date.now();
  await kv('SET', SLOT, JSON.stringify({ v: 1, box: seal(key), at }));
  last = { key, source: 'saved', at };
}
async function dropKey() { await kv('DEL', SLOT); last = null; }

/** why there is no key to work with ('' = there is one) */
const missing = k => (k.key ? '' : k.source === 'unread' ? 'server_error' : 'no_api_key');

/** why Anthropic said no, as a code the app has words for ('' = something else) */
function refusal(e) {
  const s = e && e.status;
  if (s === 400 && /usage limits?|regain access/i.test(e.message || '')) return 'usage_limit';
  if (s === 402 || (s === 400 && /credit balance|billing/i.test(e.message || ''))) return 'no_credit';
  if (s === 401) return 'bad_api_key';
  return s === 403 ? 'key_forbidden' : '';
}

module.exports = { anthropicKey, saveKey, dropKey, canSave, missing, refusal };
