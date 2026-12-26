/** Signing a device in with a code: the new one shows it, one that is signed in approves it (api/pair.js). */
import { get } from 'svelte/store';
import { user, enter } from './auth.js';

async function call(body, signed) {
  let r, j = {};
  try {
    r = await fetch('/api/pair', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(signed ? { Authorization: `Bearer ${get(user)?.token}` } : {}) }, body: JSON.stringify(body) });
    j = await r.json();
  } catch { /* no answer, or not from our server */ }
  if (!r?.ok || !j.ok) throw Object.assign(new Error(j.error || 'pair_down'), { code: j.error || 'pair_down' });
  return j;
}
export const look = code => call({ action: 'look', code }, true);
export const approve = code => call({ action: 'approve', code }, true);

// kept while it waits: a phone may close the page when its owner goes to another app to send the code
const KEY = 'melodraft_pair';
const kept = () => { try { const p = JSON.parse(localStorage.getItem(KEY)); return p?.until > Date.now() ? p : null; } catch { return null; } };
export const waiting = () => !!kept();
export const forget = () => localStorage.removeItem(KEY);

/** shows a code (onCode) and waits until it is approved; onBad(code of the error) when it cannot be. → stop() */
export function askIn(onCode, onBad) {
  let off = false, timer, p = kept();
  const end = code => { forget(); if (!off) onBad(code); };
  async function check() {
    clearTimeout(timer);
    if (off) return;
    if (Date.now() > p.until) return end('pair_expired');
    try {
      const d = await call({ action: 'check', code: p.code, secret: p.secret });
      if (off) return;
      if (d.token) { off = true; forget(); return enter(d); }
    } catch (e) { if (e.code === 'pair_expired') return end(e.code); }      // no network for a moment: it goes on asking
    if (!off) timer = setTimeout(check, 3000);
  }
  const back = () => { if (!document.hidden && p) check(); };
  document.addEventListener('visibilitychange', back);
  (async () => {
    try {
      if (!p) { const d = await call({ action: 'start' }); p = { code: d.code, secret: d.secret, until: Date.now() + d.life * 1000 }; if (off) return; localStorage.setItem(KEY, JSON.stringify(p)); }
      onCode(p.code); check();
    } catch (e) { end(e.code); }
  })();
  return () => { off = true; clearTimeout(timer); document.removeEventListener('visibilitychange', back); };
}
