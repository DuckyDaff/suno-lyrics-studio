import { writable } from 'svelte/store';

const waiting = new Set();
/**
 * A save that waits for a quiet moment (ms), but never longer than a second: text that streams in or is
 * typed without a pause is saved on the way. What still waits is saved when the page is hidden or closed.
 */
export function saver(fn, ms) {
  let t = 0, first = 0, args = [];
  const run = () => { clearTimeout(t); t = 0; first = 0; waiting.delete(run); fn(...args); };
  const call = (...a) => {
    args = a;
    const now = Date.now();
    if (!first) { first = now; waiting.add(run); }
    clearTimeout(t);
    t = setTimeout(run, Math.max(0, Math.min(ms, first + 1000 - now)));
  };
  call.flush = () => { if (first) run(); };
  return call;
}
const flushAll = () => { for (const run of [...waiting]) run(); };
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushAll);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushAll(); });
}

/* ── writing to localStorage ── */
/** what to give up when the storage is full (registered by the modules that keep things that are not needed) */
export const roomMakers = [];
const seen = new Map();             // key → its text as this tab last wrote or read it (only the keys of onOtherTab)

/** save as JSON; when the storage is full, make room and try once more */
export function put(key, value) {
  const raw = JSON.stringify(value);
  if (seen.has(key) && seen.get(key) === raw) return true;
  const write = () => { localStorage.setItem(key, raw); if (seen.has(key)) seen.set(key, raw); return true; };
  try { return write(); } catch {}
  for (const f of roomMakers) f();
  try { return write(); } catch { return false; }
}

/**
 * The app may be open in two tabs. fn(value) is called with what another tab saved under this key: when the
 * browser tells about it, when this tab is shown again, and when the returned function is called.
 */
export function onOtherTab(key, fn) {
  const read = () => { try { return localStorage.getItem(key); } catch { return null; } };
  seen.set(key, read());
  const look = () => {
    const raw = read();
    if (raw == null || raw === seen.get(key)) return;
    seen.set(key, raw);
    let v; try { v = JSON.parse(raw); } catch { return; }
    if (v && typeof v === 'object') fn(v);
  };
  window.addEventListener('storage', e => { if (e.key === key) look(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') look(); });
  return look;
}

/** writable store mirrored to localStorage (JSON). */
export function persisted(key, initial, { migrate } = {}) {
  let value = initial;
  try {
    const raw = localStorage.getItem(key);
    if (raw != null) value = { ...initial, ...JSON.parse(raw) };
    else if (migrate) value = { ...initial, ...(migrate() || {}) };
  } catch {}
  const store = writable(value);
  store.subscribe(saver(v => put(key, v), 150));
  return store;
}

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
