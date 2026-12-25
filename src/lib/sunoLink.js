/** Suno's model versions stay up to date by themselves: the server (api/suno.js) asks the connected Suno account, and the list comes here. */
import { get } from 'svelte/store';
import { user } from './auth.js';
import { settings } from './settings.js';
import { sunoLive, limits, byVersion } from './suno.js';
import { errMsg } from './aiError.js';
import { view } from './ui.js';
import { t } from './i18n.js';
import { toast } from './toast.js';
import { onOtherTab } from './persist.js';

async function call(method, query = '') {
  let r, j = {};
  try {
    r = await fetch('/api/suno' + query, { method, headers: { Authorization: `Bearer ${get(user)?.token || ''}` } });
    j = await r.json();
  } catch { /* no answer, or not from our server */ }
  if (!r?.ok || !j.ok) throw Object.assign(new Error(j.error || 'server_error'), { code: j.error || 'server_error' });
  return j;
}

let running = null;
/** → what the server knows about the connection; the list is put in place, and a version that was not there before is told about */
export function checkVersions(now = false) {
  if (now) return ask(true);
  // the start of the app and the Settings page may ask together: one question, one answer
  return (running ??= ask(false).finally(() => { running = null; }));
}
async function ask(now) {
  const j = await call('GET', now ? '?now=1' : ''), before = limits('auto').id;
  if (Array.isArray(j.list) && j.list.length) sunoLive.set({ list: j.list.filter(x => typeof x === 'string'), style: +j.style || 0, lyrics: +j.lyrics || 0 });
  const newest = limits('auto');
  if (byVersion(newest.id, before) < 0) toast(get(t)(get(settings).sunoVersion === 'auto' ? 'svNewAuto' : 'svNew', { v: newest.label }), 'success', 7000);
  return j;
}
/** the way to Suno's own sign-in page */
export async function connect() { location.assign((await call('POST')).url); }
export const disconnect = () => call('DELETE');

let checked = 0;
const TOLD = 'melodraft_suno_lost';
function check() {
  const u = get(user);
  if (!u || u.role === 'kid' || Date.now() - checked < 3600e3) return;
  checked = Date.now();
  // no answer: the list we have is good. A connection that expired is told about once (only the admin gets a state)
  checkVersions().then(({ state }) => {
    if (state === '') localStorage.removeItem(TOLD);
    if (state !== 'suno_again' || localStorage.getItem(TOLD)) return;
    localStorage.setItem(TOLD, '1');
    toast(get(t)('svLost'), 'error', 9000);
  }).catch(() => {});
}
/** once, when the app starts */
export function startVersions() {
  onOtherTab('melodraft_suno_live', v => sunoLive.set({ list: [], style: 0, lyrics: 0, ...v }));
  // back from Suno's sign-in page
  const back = new URLSearchParams(location.search).get('suno');
  if (back) {
    history.replaceState(history.state, '', location.pathname + location.hash);
    if (get(user)) view.set('settings');
    setTimeout(() => (back === 'ok' ? toast(get(t)('svConnected'), 'success', 5000) : toast(errMsg(/^suno_[a-z]+$/.test(back) ? back : 'suno_down'), 'error', 8000)), 300);
  }
  user.subscribe(u => { if (u) check(); else checked = 0; });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
}
