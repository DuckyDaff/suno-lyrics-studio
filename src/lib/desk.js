/**
 * The mastering desk: a page of its own that runs on the user's computer. The site only knows its address
 * (kept on this device) and opens it. The desk hands its address over with a link: <site>/#desk=<address>.
 */
import { get, writable } from 'svelte/store';
import { settings, setSetting } from './settings.js';
import { song } from './song.js';
import { autoTitle } from './launch.js';

/** an address of this computer, or of a computer in the user's own Tailscale network → its origin, or '' */
export function deskAddress(text) {
  let s = (text || '').trim(); if (s && !/^[a-z]+:\/\//i.test(s)) s = (/^(localhost|127\.)/i.test(s) ? 'http://' : 'https://') + s;
  try {
    const u = new URL(s), here = ['localhost', '127.0.0.1'].includes(u.hostname);
    return (here && /^https?:$/.test(u.protocol)) || (u.protocol === 'https:' && u.hostname.endsWith('.ts.net')) ? u.origin : '';
  } catch { return ''; }
}
/** an address that came in a link: it waits for the user's yes */
export const deskOffer = writable('');
export function readDeskLink() {
  const m = location.hash.match(/^#desk=([^&]+)/); if (!m) return false;
  history.replaceState(null, '', location.pathname + location.search);
  let a = ''; try { a = deskAddress(decodeURIComponent(m[1])); } catch {}
  if (a && a !== get(settings).deskUrl) deskOffer.set(a);
  return !!a;
}
export function connectDesk(text) {
  const a = deskAddress(text); if (!a) return false;
  setSetting('deskUrl', a); deskOffer.set(''); return true;
}
/** opens the desk; a song it already has by this name opens in it */
export function openDesk() {
  const a = deskAddress(get(settings).deskUrl); if (!a) return;
  const name = autoTitle(get(song)); window.open(a + '/' + (name ? '?song=' + encodeURIComponent(name) : ''), '_blank', 'noopener');
}
