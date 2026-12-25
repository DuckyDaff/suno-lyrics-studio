// api/suno-callback.js — Suno sends the browser here after the owner approved (or refused) the connection.
const { finish } = require('./_suno.js');

module.exports = async function handler(req, res) {
  const q = req.query || {}, one = k => (typeof q[k] === 'string' ? q[k] : undefined);
  const nonce = /(?:^|;\s*)__Host-suno=([A-Za-z0-9_-]+)/.exec(req.headers.cookie || '')?.[1];
  let result = 'ok';
  if (req.method !== 'GET') return res.status(405).end();
  try { await finish({ state: one('state'), code: one('code'), iss: one('iss'), error: one('error'), nonce }); }
  catch (e) { result = String(e?.code || '').startsWith('suno_') ? e.code : 'suno_down'; console.error('suno: callback', e?.name, result); }
  res.setHeader('Set-Cookie', '__Host-suno=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Location', `/?suno=${result}`);
  return res.status(302).end();
};
