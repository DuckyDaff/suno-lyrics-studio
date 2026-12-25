/**
 * Song library: every song the user worked on, kept locally (localStorage) and
 * mirrored to the cloud by sync.js. The `song` store (song.js) is the one being
 * edited; this module keeps it upserted in the library and offers open / new /
 * duplicate / delete / versions.
 */
import { writable, derived, get } from 'svelte/store';
import { song, blankSong, resetHistory, stamp } from './song.js';
import { put, saver, uid } from './persist.js';

const KEY = 'melodraft_v2_songs';
const MAX_VERSIONS = 20;            // versions the user saved
const MAX_AUTO = 5;                 // and, apart from them, versions the app saves by itself before words are replaced
const MAX_DEL = 100;                // deleted versions remembered, so another device does not bring them back
const CLOUD_MAX = 116 * 1024;       // the server refuses a song over 120KB (api/songs.js)

function load() { try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } }

/** [{ id, title, style, exclude, sections, updatedAt, createdAt, deleted?, versions?, delVersions? }] */
export const songs = writable(load());
songs.subscribe(saver(list => put(KEY, list), 300));

/** songs that were deleted on another device while they were open here */
export const goneElsewhere = new Set();
/** songs whose versions changed without an edit of the words: they still have to go up (sync.js) */
export const needPush = new Set();

/* ── versions ── */
/** one deterministic list on every device: newest first, without deleted ones, few automatic ones */
function normVersions(list, deleted = []) {
  const gone = new Set(deleted), seen = new Set();
  let autos = 0, own = 0;
  return [...list].sort((a, b) => b.ts - a.ts)
    .filter(v => v && !gone.has(v.ts) && !seen.has(v.ts) && seen.add(v.ts))
    .filter(v => (v.auto ? ++autos <= MAX_AUTO : ++own <= MAX_VERSIONS));
}
const tsOf = l => (l || []).map(v => v.ts).join();
const bytes = o => new TextEncoder().encode(JSON.stringify(o)).length;

/** the copy that goes to the cloud: a song with many versions keeps the newest ones that fit (all stay on this device) */
export function forCloud(e) {
  if (!e.versions?.length || bytes(e) <= CLOUD_MAX) return e;
  let room = CLOUD_MAX - bytes({ ...e, versions: [] });
  const fit = new Set();
  for (const v of [...e.versions.filter(x => !x.auto), ...e.versions.filter(x => x.auto)]) {
    const b = bytes(v) + 1;
    if (b <= room) { room -= b; fit.add(v.ts); }
  }
  return { ...e, versions: e.versions.filter(v => fit.has(v.ts)) };
}

/** visible (non-deleted) songs, newest first */
export const songList = derived(songs, list =>
  list.filter(s => !s.deleted).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)));

let applying = false;   // true while we replace the current song from the library (avoid echo)

const strip = e => { const { versions, delVersions, createdAt, deleted, ...rest } = e; return rest; };

/* the library may hold a later copy of the song that was open (saved by another tab, or when only one of the two could be saved) */
{
  const cur = get(song), e = get(songs).find(x => x.id === cur.id && !x.deleted);
  if (e && (e.updatedAt || 0) > (cur.updatedAt || 0)) { song.set(strip(e)); resetHistory(); }
}

// keep the current song upserted in the library
song.subscribe(s => {
  if (applying || !s || !s.id) return;
  songs.update(list => {
    const i = list.findIndex(x => x.id === s.id);
    const prev = i >= 0 ? list[i] : null;
    if (!prev && !s.title && !s.style && !s.sections.some(q => (q.text || '').trim())) return list;
    const entry = { ...s, createdAt: prev?.createdAt || s.createdAt || s.updatedAt || Date.now(), versions: prev?.versions || [], ...(prev?.delVersions ? { delVersions: prev.delVersions } : {}), deleted: false };
    if (prev && JSON.stringify(prev) === JSON.stringify(entry)) return list;
    const next = [...list];
    i >= 0 ? (next[i] = entry) : next.push(entry);
    return next;
  });
});

/** who sings to whom in a song, whether it is open or not (undefined when there is no such song) */
export function voiceOf(id) {
  const s = get(song).id === id ? get(song) : get(songs).find(x => x.id === id && !x.deleted);
  return s ? s.voice || '' : undefined;
}

export function openSong(id) {
  const e = get(songs).find(x => x.id === id && !x.deleted);
  if (!e) return false;
  applying = true;
  song.set(strip(e));
  resetHistory();
  applying = false;
  return true;
}

export function newSong() {
  applying = true;
  song.set(blankSong());
  resetHistory();
  applying = false;
}

export function duplicateSong(id) {
  const e = get(songs).find(x => x.id === id);
  if (!e) return;
  const copy = { ...strip(e), id: uid(), title: e.title ? e.title + ' (2)' : '', sections: e.sections.map(q => ({ ...q, id: uid() })), updatedAt: Date.now(), createdAt: Date.now(), versions: [] };
  songs.update(l => [...l, copy]);
  openSong(copy.id);
}

export function deleteSong(id) {
  goneElsewhere.delete(id);
  songs.update(l => l.map(x => x.id === id ? { id, title: x.title || '', deleted: true, updatedAt: stamp(x.updatedAt) } : x));
  if (get(song).id === id) {
    const next = get(songList)[0];
    next ? openSong(next.id) : newSong();
  }
}

const bodyOf = v => JSON.stringify([v.title || '', v.style || '', v.exclude || '', (v.sections || []).map(q => [q.name, q.text || ''])]);
const hasBody = s => !!(s.style || '').trim() || (s.sections || []).some(q => (q.text || '').trim());
const versionOf = (s, auto, ts = Date.now()) => ({ ts, label: '', ...(auto ? { auto: true } : {}), title: s.title, style: s.style, exclude: s.exclude, sections: s.sections.map(q => ({ ...q })), ...(s.said?.length ? { said: s.said } : {}) });
function addVersion(s, auto) {
  const v = versionOf(s, auto);
  // deleted on another device while it is open here: whoever keeps working on it wants it back
  if (s.id === get(song).id && !get(songs).some(x => x.id === s.id && !x.deleted)) {
    if (!hasBody(s) && !s.title) return false;
    song.set({ ...s, updatedAt: stamp(s.updatedAt) });
  }
  songs.update(l => l.map(x => {
    if (x.id !== s.id || x.deleted) return x;
    const same = auto && (x.versions || []).find(q => bodyOf(q) === bodyOf(v));
    if (same && !same.auto) return x;                       // the user saved these words already
    needPush.add(x.id);
    // kept automatically before: the new copy takes the place of the old one, or it would be the first to be dropped
    const del = same ? { delVersions: [...(x.delVersions || []), same.ts].slice(-MAX_DEL) } : {};
    return { ...x, ...del, versions: normVersions([v, ...(x.versions || [])], del.delVersions || x.delVersions) };
  }));
  return true;
}

/** snapshot the current song into its version list. Returns whether there was something to save */
export function saveVersion() { return addVersion(get(song), false); }

/** the same, by the app itself: called right before the words are replaced as a whole */
export function keepVersion(s = get(song)) {
  if (hasBody(s)) addVersion(s, true);
}

export function restoreVersion(songId, ts) {
  const e = get(songs).find(x => x.id === songId);
  const v = e?.versions?.find(q => q.ts === ts);
  if (!v) return false;
  // the words on screen now stay reachable: restoring clears the undo steps
  const cur = get(song);
  keepVersion(cur.id === songId ? cur : e);
  // an edit like any other: the library and the cloud get the restored words
  song.set({ ...strip(e), title: v.title, style: v.style, exclude: v.exclude || '', sections: v.sections.map(q => ({ ...q })), said: v.said || [], updatedAt: stamp(e.updatedAt) });
  resetHistory();
  return true;
}

export function deleteVersion(songId, ts) {
  needPush.add(songId);
  // remember what was deleted, or the copy on another device would bring it back
  songs.update(l => l.map(x => x.id === songId ? { ...x, versions: (x.versions || []).filter(q => q.ts !== ts), delVersions: [...(x.delVersions || []), ts].slice(-MAX_DEL) } : x));
}

/**
 * Write words into a section of a song that is not open any more, only while that section is still empty.
 * snap: the song as it was left (it becomes a song in the library if it was not one). Returns whether it was written
 */
export function fillLeft(snap, secId, text) {
  let done = false;
  songs.update(l => {
    const i = l.findIndex(x => x.id === snap.id), e = i >= 0 ? l[i] : { ...snap, createdAt: Date.now(), versions: [], deleted: false };
    const x = !e.deleted && e.sections.find(q => q.id === secId);
    if (!x || (x.text || '').trim()) return l;
    done = true;
    const n = { ...e, sections: e.sections.map(q => (q === x ? { ...q, text } : q)), updatedAt: stamp(e.updatedAt) };
    return i >= 0 ? l.map(q => (q === e ? n : q)) : [...l, n];
  });
  return done;
}

/**
 * Merge songs coming from the cloud: the words are last-writer-wins by updatedAt, the versions of both sides
 * are kept. confirmedAt(id): the last updatedAt of this device the cloud is known to have. Words that were
 * never uploaded and lose to a newer copy (written offline, for example) are kept as a version.
 */
export function mergeRemote(remote, confirmedAt = () => 0) {
  let changedCurrent = false;
  songs.update(list => {
    const next = [...list];
    for (const r of remote) {
      if (!r || !r.id) continue;
      const i = next.findIndex(x => x.id === r.id);
      const l = i >= 0 ? next[i] : null;
      const newer = !l || (r.updatedAt || 0) > (l.updatedAt || 0);
      if (r.deleted || l?.deleted) {
        if (!newer) continue;
        i >= 0 ? (next[i] = r) : next.push(r);
        if (get(song).id === r.id) changedCurrent = true;
        continue;
      }
      const del = [...new Set([...(r.delVersions || []), ...(l?.delVersions || [])])].sort((a, b) => a - b).slice(-MAX_DEL);
      const lost = l && newer && (l.updatedAt || 0) > confirmedAt(r.id) && hasBody(l) && bodyOf(l) !== bodyOf(r)
        && !(l.versions || []).some(v => bodyOf(v) === bodyOf(l)) ? [versionOf(l, true)] : [];
      // the same words, and one side has noted which of them were written the other way for Suno (songTools.js)
      const said = [...new Set([...(l?.said || []), ...(r.said || [])])], same = !!l && !newer && r.updatedAt === l.updatedAt && said.length > 0;
      const merged = {
        ...(newer ? { ...r, createdAt: r.createdAt || l?.createdAt || r.updatedAt } : l),
        versions: normVersions([...lost, ...(r.versions || []), ...(l?.versions || [])], del),
        ...(del.length ? { delVersions: del } : {}),
        ...(same ? { said } : {}),
      };
      // versions or deletions the cloud has not seen yet
      if (tsOf(forCloud(merged).versions) !== tsOf(r.versions) || del.join() !== [...(r.delVersions || [])].sort((a, b) => a - b).join()) needPush.add(r.id);
      if (!newer && !(same && said.length > (l.said || []).length) && tsOf(merged.versions) === tsOf(l.versions) && del.length === (l.delVersions || []).length) continue;
      i >= 0 ? (next[i] = merged) : next.push(merged);
      if (newer && get(song).id === r.id) changedCurrent = true;
    }
    return next;
  });
  if (changedCurrent) {
    const cur = get(songs).find(x => x.id === get(song).id);
    applying = true;
    if (cur && !cur.deleted) { song.set(strip(cur)); resetHistory(); }   // undo must not take back the other device's words
    // deleted there and still open here: the words stay on screen, and an edit from now on is later than the deletion
    else if (cur) { goneElsewhere.add(cur.id); song.update(s => ({ ...s, updatedAt: cur.updatedAt })); }
    applying = false;
  }
}
