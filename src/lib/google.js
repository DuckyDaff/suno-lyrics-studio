/** Signing in with a Google account: the server (api/google.js) knows whose it is, and the choice itself is made on Google's page. */
import { get, writable } from 'svelte/store';
import { user } from './auth.js';
import { errMsg } from './aiError.js';
import { view } from './ui.js';
import { t } from './i18n.js';
import { toast } from './toast.js';

async function call(method) {
  const me = get(user);
  let r, j = {};
  try {
    r = await fetch('/api/google', { method, headers: { ...(me ? { Authorization: `Bearer ${me.token}` } : {}), ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}) }, ...(method === 'POST' ? { body: '{}' } : {}) });
    j = await r.json();
  } catch { /* no answer, or not from our server */ }
  if (!r?.ok || !j.ok) throw Object.assign(new Error(j.error || 'google_down'), { code: j.error || 'google_down' });
  return j;
}
/** → { on: is it possible here, email: the Google account that is connected } */
export const googleState = () => call('GET');
const CONNECTING = 'melodraft_google';
/** to Google's page: to connect an account when signed in, and else to sign in */
export async function toGoogle() {
  const { url } = await call('POST');
  if (get(user)) sessionStorage.setItem(CONNECTING, '1');
  location.assign(url);
  // the button stays pressed while the page is on its way
  await new Promise(r => setTimeout(r, 3000));
}
export const dropGoogle = () => call('DELETE');

/** why signing in did not work, for the sign-in screen */
export const googleBad = writable('');
/** once, when the app starts: back from Google's page */
export function startGoogle() {
  const q = new URLSearchParams(location.search), back = q.get('google');
  if (!back) return;
  history.replaceState(history.state, '', location.pathname + location.hash);
  const code = /^google_[a-z]+$/.test(back) ? back : 'google_down', connecting = sessionStorage.getItem(CONNECTING);
  sessionStorage.removeItem(CONNECTING);
  if (!get(user)) { if (code !== 'google_linked') googleBad.set(code); return; }
  // already signed in, and an old page of Google was used again: nothing went wrong
  if (code !== 'google_linked' && !connecting) return;
  view.set('settings');
  setTimeout(() => (code === 'google_linked' ? toast(get(t)('ggLinked'), 'success', 5000) : toast(errMsg(code), 'error', 9000)), 300);
}
