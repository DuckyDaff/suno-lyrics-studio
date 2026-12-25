// api/suno.js — the model versions of Suno, and the connection that keeps them up to date.
//   GET            → { ok, connected, list, style, lyrics, at } for everyone signed in; the admin also gets { state, plan, credits }
//   GET ?now=1     → the same, asked from Suno now (admin)
//   POST           → { ok, url }: where the admin signs in to Suno (comes back to api/suno-callback.js)
//   DELETE         → forgets the connection (admin); cancelled: Suno confirmed that the permission is gone there too
const { canSave, verifyToken, bearer } = require('./_vault.js');
const { SITE, begin, versions, disconnect } = require('./_suno.js');

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  const json = (status, obj) => res.status(status).end(JSON.stringify(obj));

  if (!canSave()) return json(503, { ok: false, error: 'no_secret' });
  let who;
  try { who = verifyToken(bearer(req)); } catch { return json(401, { ok: false, error: 'unauthorized' }); }
  const admin = who.role === 'admin';
  if (!admin && who.role !== 'user') return json(403, { ok: false, error: 'admin_only' });

  try {
    if (req.method === 'GET') {
      const v = await versions(admin && !!req.query?.now), m = v.models || {};
      return json(200, { ok: true, connected: v.connected, list: m.list || [], style: m.style || 0, lyrics: m.lyrics || 0, at: m.at || 0,
        ...(admin ? { state: v.state, plan: v.connected ? m.plan || '' : '', credits: v.connected ? m.credits ?? null : null } : {}) });
    }
    if (!admin) return json(403, { ok: false, error: 'admin_only' });
    if (req.method === 'POST') {
      // Suno sends the browser back to the site's own address, so the sign-in has to start there too
      if (`https://${req.headers.host}` !== SITE) return json(409, { ok: false, error: 'suno_address' });
      const { url, nonce } = await begin(who.username);
      res.setHeader('Set-Cookie', `__Host-suno=${nonce}; Path=/; Max-Age=600; Secure; HttpOnly; SameSite=Lax`);
      return json(200, { ok: true, url });
    }
    if (req.method === 'DELETE') return json(200, { ok: true, connected: false, cancelled: await disconnect() });
    return json(405, { ok: false, error: 'method' });
  } catch (e) {
    const code = e?.message === 'no_store' ? 'no_store' : String(e?.code || '').startsWith('suno_') ? e.code : 'suno_down';
    console.error('suno:', req.method, e?.name, code);
    return json(503, { ok: false, error: code });
  }
};
