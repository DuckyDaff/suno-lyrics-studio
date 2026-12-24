/** Cloud sync of the song library via /api/songs (Redis). Last-writer-wins by updatedAt. */
import { writable, get } from 'svelte/store';
import { songs, mergeRemote, needPush, forCloud } from './songs.js';
import { artists, mergeRemoteArtists } from './artists.js';
import { user } from './auth.js';
import { debounce, saver } from './persist.js';

/** 'idle' | 'syncing' | 'ok' | 'error' | 'off' */
export const syncState = writable('idle');
export const lastSync = writable(0);
/** songs the cloud did not take: [{ id, title, code }] — the others are synced as usual */
export const syncFailed = writable([]);

const synced = new Map();           // id → updatedAt last confirmed in the cloud
const syncedA = new Map();          // same, for artists
/** the same, kept between visits: tells words that never left this device from words that did */
const confirmed = (() => { try { return JSON.parse(localStorage.getItem('melodraft_v2_synced') || '{}') || {}; } catch { return {}; } })();
const saveConfirmed = saver(() => { try { localStorage.setItem('melodraft_v2_synced', JSON.stringify(confirmed)); } catch {} }, 300);
function confirm(id, at) { if (confirmed[id] !== at) { confirmed[id] = at; saveConfirmed(); } }
/** take songs from the cloud into the library */
function take(list) {
  mergeRemote(list, id => confirmed[id] || 0);
  for (const s of list) confirm(s.id, s.updatedAt || 0);
}
const failed = new Map();           // id → { title, code, updatedAt }
let started = false;

const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${get(user)?.token || ''}` });

async function push(entry) {
  needPush.delete(entry.id);          // a version saved while this is on its way asks for another push
  const r = await fetch('/api/songs', { method: 'PUT', headers: headers(), body: JSON.stringify({ song: forCloud(entry) }) });
  if (r.status === 401) throw new Error('unauthorized');
  const j = await r.json().catch(() => ({}));
  // a refusal of this song only; anything else (the server or the store is down) stops the round
  if (!j.ok) throw Object.assign(new Error(j.error || 'push'), { song: ['too_large', 'bad_song', 'too_many'].includes(j.error), code: j.error || 'push' });
  synced.set(entry.id, j.kept === 'remote' && j.song ? j.song.updatedAt || 0 : entry.updatedAt);
  if (j.kept === 'remote' && j.song) take([j.song]);
  else confirm(entry.id, entry.updatedAt);
}

function settle() {
  syncFailed.set([...failed].map(([id, f]) => ({ id, ...f })));
  if (failed.size) syncState.set('error');
  else { syncState.set('ok'); lastSync.set(Date.now()); }
}

const pushDirty = debounce(async () => {
  if (!get(user)) return;
  const list = get(songs);
  for (const id of failed.keys()) if (!list.some(s => s.id === id && !s.deleted)) failed.delete(id);
  const dirty = list.filter(s => ((s.updatedAt || 0) > (synced.get(s.id) || 0) || needPush.has(s.id))
    // a song refused for its size is tried again only after it changed
    && !(failed.get(s.id)?.code === 'too_large' && failed.get(s.id).updatedAt === s.updatedAt));
  if (!dirty.length) return;
  syncState.set('syncing');
  try {
    for (const s of dirty) {
      try { await push(s); failed.delete(s.id); }
      catch (e) {
        needPush.add(s.id);
        if (!e.song) throw e;       // offline, signed out, no cloud: nothing else would pass either
        failed.set(s.id, { title: s.title || '', code: e.code, updatedAt: s.updatedAt });
      }
    }
    settle();
  } catch (e) { syncState.set(e.message === 'unauthorized' || e.code === 'no_store' ? 'off' : 'error'); }
}, 1500);

/* artists ("hats"): same last-writer-wins, kept in /api/songs?type=artists */
const pushArtists = debounce(async () => {
  if (!get(user)) return;
  const dirty = get(artists).filter(a => (a.updatedAt || 0) > (syncedA.get(a.id) || 0));
  try {
    for (const a of dirty) {
      const r = await fetch('/api/songs?type=artists', { method: 'PUT', headers: headers(), body: JSON.stringify({ song: a }) });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || 'push');
      if (j.kept === 'remote' && j.song) mergeRemoteArtists([j.song]);
      syncedA.set(a.id, a.updatedAt);
    }
  } catch {}
}, 1500);

async function pullArtists() {
  try {
    const r = await fetch('/api/songs?type=artists', { headers: headers() });
    if (!r.ok) return;
    const j = await r.json();
    if (!j.ok) return;
    for (const a of j.songs) syncedA.set(a.id, a.updatedAt || 0);
    mergeRemoteArtists(j.songs);
    pushArtists();
  } catch {}
}

export async function pullAll() {
  if (!get(user)) return;
  syncState.set('syncing');
  try {
    const r = await fetch('/api/songs', { headers: headers() });
    if (r.status === 401) { syncState.set('off'); return; }
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || 'pull');
    for (const s of j.songs) synced.set(s.id, s.updatedAt || 0);
    take(j.songs);
    await pullArtists();
    settle();
    pushDirty();          // anything newer locally goes up
  } catch (e) { syncState.set(e.message === 'no_store' ? 'off' : 'error'); }
}

export function startSync() {
  if (started) return;
  started = true;
  songs.subscribe(() => pushDirty());
  artists.subscribe(() => pushArtists());
  let lastUser = null;
  user.subscribe(u => {
    const name = u?.username || null;
    if (name === lastUser) return;
    lastUser = name;
    if (u) pullAll(); else syncState.set('off');
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pullAll(); });
  setInterval(() => { if (document.visibilityState === 'visible') pullAll(); }, 90000);
}
