/** How many ideas from Gala were not looked at yet (asked once in a while, for the number on her tab). */
import { get, writable } from 'svelte/store';
import { user } from './auth.js';

export const kidNew = writable(0);
let asked = 0;
export async function countKid() {
  if (Date.now() - asked < 120000) return;
  asked = Date.now();
  try {
    const r = await fetch('/api/kid?action=list', { headers: { Authorization: `Bearer ${get(user)?.token || ''}` } });
    const j = await r.json();
    if (r.ok && j.ok) kidNew.set((j.ideas || []).filter(i => (i.status || 'new') === 'new').length);
  } catch {}
}
