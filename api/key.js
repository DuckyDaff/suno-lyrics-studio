// api/key.js — the Anthropic key, from the Settings page. For the site's admin only.
//   GET            → { ok, source: 'saved' | 'env' | 'none' | 'unread', tail, at, state: 'ok' | 'unknown' | a refusal }
//   POST   {key}   → checks the key with Anthropic, then saves it encrypted
//   DELETE         → forgets the saved key (the one set on the server is used again)
// The key itself never goes back to the browser and never to the log.
const crypto = require('crypto');
const sdk = require('@anthropic-ai/sdk');
const Anthropic = sdk.Anthropic || sdk.default || sdk;
const { anthropicKey, saveKey, dropKey, canSave, missing, refusal } = require('./_key.js');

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

const client = apiKey => new Anthropic({ apiKey, maxRetries: 1, timeout: 10000 });
/** free: is the key accepted (whether there is credit left is known only by writing) */
async function look(key) {
  try { await client(key).models.list({ limit: 1 }); return 'ok'; }
  catch (e) { const r = refusal(e); return r && r !== 'key_forbidden' ? r : 'unknown'; }
}
/** one word from the model the site uses: the only sure way to know that the key can write and is paid for */
async function tryKey(key) {
  try {
    await client(key).messages.create({ model: process.env.ANTHROPIC_MODEL_FAST || 'claude-sonnet-5', max_tokens: 1, thinking: { type: 'disabled' }, messages: [{ role: 'user', content: 'Hi' }] });
    return 'ok';
  } catch (e) {
    // busy, or a model that is not there: the key itself was accepted
    return refusal(e) || ([404, 429, 529].includes(e && e.status) ? 'ok' : 'unknown');
  }
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  const json = (status, obj) => res.status(status).end(JSON.stringify(obj));

  if (!canSave()) return json(503, { ok: false, error: 'no_secret' });
  let who;
  try { who = verifyToken((req.headers.authorization || '').replace(/^Bearer\s+/i, '')); }
  catch { return json(401, { ok: false, error: 'unauthorized' }); }
  if (who.role !== 'admin') return json(403, { ok: false, error: 'admin_only' });

  const status = async state => {
    const k = await anthropicKey();
    return { ok: true, source: k.source, at: k.at || 0, tail: k.key ? k.key.slice(-4) : '', state: state || (missing(k) || await look(k.key)) };
  };

  try {
    if (req.method === 'GET') return json(200, await status());
    if (req.method === 'POST') {
      const key = String((req.body && req.body.key) || '').trim();
      if (!/^sk-ant-[A-Za-z0-9_-]{20,300}$/.test(key)) return json(400, { ok: false, error: 'key_shape' });
      const state = await tryKey(key);
      // a key without credit is a good key: it is saved, and the page says what is missing
      if (!['ok', 'no_credit', 'usage_limit'].includes(state)) return json(422, { ok: false, error: { unknown: 'key_unchecked', bad_api_key: 'key_refused' }[state] || state });
      await saveKey(key);
      console.log('key: replaced from Settings');
      return json(200, await status(state));
    }
    if (req.method === 'DELETE') { await dropKey(); console.log('key: the saved key was removed'); return json(200, await status()); }
    return json(405, { ok: false, error: 'method' });
  } catch (e) {
    console.error('key:', e && e.name, e && e.message === 'no_store' ? 'no_store' : '');
    return json(503, { ok: false, error: e && e.message === 'no_store' ? 'no_store' : 'server_error' });
  }
};
