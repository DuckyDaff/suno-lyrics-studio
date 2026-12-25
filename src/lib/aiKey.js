/** The Anthropic key of the site (api/key.js): it is sent once, and only its state comes back. */
import { get } from 'svelte/store';
import { user } from './auth.js';

async function call(method, body) {
  let r, j = {};
  try {
    r = await fetch('/api/key', { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${get(user)?.token || ''}` }, ...(body ? { body: JSON.stringify(body) } : {}) });
    j = await r.json();
  } catch { /* no answer, or not from our server */ }
  if (!r?.ok || !j.ok) throw Object.assign(new Error(j.error || 'server_error'), { code: j.error || 'server_error' });
  return j;
}
/** → { source: 'saved' | 'env' | 'none', tail, at, state } */
export const keyState = () => call('GET');
export const saveKey = key => call('POST', { key });
export const dropKey = () => call('DELETE');
