import { writable, get, derived } from 'svelte/store';
import { debounce, put, saver, uid } from './persist.js';
import { nextName } from './sections.js';
import { newSaid } from './hebrew/say.js';

const KEY = 'melodraft_v2_song';

const sec = (name, text = '') => ({ id: uid(), name, text, dir: 'rtl' });

export function blankSong() {
  return {
    id: uid(),
    title: '',
    style: '',
    exclude: '',
    sections: [sec('Verse 1'), sec('Chorus'), sec('Verse 2')],
    updatedAt: Date.now(),
  };
}

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && Array.isArray(s.sections)) return s;
  } catch {}
  // migrate v1 autosave if present
  try {
    const v1 = JSON.parse(localStorage.getItem('melodraft_autosave') || 'null');
    if (v1 && Array.isArray(v1.sections)) {
      return {
        id: uid(), title: v1.title || '', style: v1.stylePrompt || '', exclude: '',
        sections: v1.sections.map(s => ({ id: uid(), name: s.name, text: s.text || '', dir: s.dir || 'rtl' })),
        updatedAt: Date.now(),
      };
    }
  } catch {}
  return null;
}

export const song = writable(load() || blankSong());
export const restoredFromSave = !!load();

/* ── autosave ── */
const save = saver(s => put(KEY, s), 300);
song.subscribe(save);

/* ── undo / redo ── */
const LIMIT = 60;
/* a step is the content without updatedAt; said (which of its words are written the other way for Suno) goes with it, and makes no step of its own */
const snapOf = s => { const { updatedAt, said, ...rest } = s; return { snap: JSON.stringify(rest), said }; };
let history = [snapOf(get(song))];
let ptr = 0;
export const canUndo = writable(false);
export const canRedo = writable(false);
function syncFlags() { canUndo.set(ptr > 0); canRedo.set(ptr < history.length - 1); }

function commit() {
  const now = snapOf(get(song));
  if (now.snap === history[ptr].snap) { history[ptr] = now; return; }
  history = history.slice(0, ptr + 1);
  history.push(now);
  if (history.length > LIMIT) history.shift();
  ptr = history.length - 1;
  syncFlags();
}
const commitSoon = debounce(commit, 600);

/** the time of an edit: always later than the one before it, also when that came from a device whose clock is ahead */
export const stamp = prev => Math.max(Date.now(), (prev || 0) + 1);

function restore(i) {
  ptr = i;
  // undo is an edit too: with its old time the next cloud sync would bring the undone text back
  const { snap, said } = history[ptr];
  song.set({ ...JSON.parse(snap), ...(said ? { said } : {}), updatedAt: stamp(get(song).updatedAt) });
  syncFlags();
}
// commit() first: words typed in the last moment are a step of their own, not lost
export function undo() { commit(); if (ptr > 0) restore(ptr - 1); }
/** called whenever another song is opened, so undo never reaches into a different song */
export function resetHistory() { history = [snapOf(get(song))]; ptr = 0; syncFlags(); }
export function redo() { commit(); if (ptr < history.length - 1) restore(ptr + 1); }

/* ── mutations ── */
function mutate(fn, { typing = false } = {}) {
  if (!typing) commit();          // text typed a moment ago stays a separate undo step
  // a new object each time: the library, a duplicate or a snapshot may hold the old one
  song.update(cur => {
    const s = { ...cur, sections: cur.sections.map(x => ({ ...x })) };
    fn(s);
    const old = new Map(cur.sections.map(x => [x.id, x.text || ''])), add = s.sections.flatMap(x => newSaid(old.get(x.id) || '', x.text || ''));
    if (add.length) s.said = [...new Set([...(s.said || []), ...add])];
    s.updatedAt = stamp(cur.updatedAt);
    return s;
  });
  typing ? commitSoon() : commit();
}

export const actions = {
  setTitle:   v => mutate(s => { s.title = v; }, { typing: true }),
  setStyle:   v => mutate(s => { s.style = v; }, { typing: true }),
  setExclude: v => mutate(s => { s.exclude = v; }, { typing: true }),
  setCoverPrompt: v => mutate(s => { s.coverPrompt = v; }),
  setCover: v => mutate(s => { s.coverPath = v; }),
  /** who sings to whom: 'm>f' | 'm>m' | 'f>m' | 'f>f' | '' (decides gendered nikud and wording) */
  setVoice: v => mutate(s => { s.voice = v || ''; }),
  /** which artist ("hat") the song is released under: { id, name, emoji } or null */
  setArtist: a => mutate(s => { s.artist = a ? { id: a.id, name: a.name, emoji: a.emoji || '🎧' } : null; }),
  setText:    (id, v) => mutate(s => { const x = s.sections.find(q => q.id === id); if (x) x.text = v; }, { typing: true }),
  setName:    (id, v) => mutate(s => { const x = s.sections.find(q => q.id === id); if (x) x.name = v; }),
  toggleDir:  id => mutate(s => { const x = s.sections.find(q => q.id === id); if (x) x.dir = x.dir === 'rtl' ? 'ltr' : 'rtl'; }),
  toggleAllDir: () => mutate(s => {
    const rtl = s.sections.filter(x => x.dir !== 'ltr').length >= s.sections.length / 2;
    s.sections.forEach(x => { x.dir = rtl ? 'ltr' : 'rtl'; });
  }),
  add: (base, text = '', afterId = null) => {
    let created;
    mutate(s => {
      created = sec(nextName(s.sections, base), text);
      const i = afterId ? s.sections.findIndex(q => q.id === afterId) : -1;
      i >= 0 ? s.sections.splice(i + 1, 0, created) : s.sections.push(created);
    });
    return created;
  },
  remove: id => mutate(s => { s.sections = s.sections.filter(q => q.id !== id); }),
  move: (id, delta) => mutate(s => {
    const i = s.sections.findIndex(q => q.id === id), j = i + delta;
    if (i < 0 || j < 0 || j >= s.sections.length) return;
    [s.sections[i], s.sections[j]] = [s.sections[j], s.sections[i]];
  }),
  /** replace each of the sections `ids` with `parts` ([{ name, text }]), in one undo step (the first part keeps the id) */
  replaceSections: (ids, parts) => mutate(s => {
    for (const id of ids) {
      const i = s.sections.findIndex(q => q.id === id);
      if (i < 0) continue;
      const dir = s.sections[i].dir;
      s.sections.splice(i, 1, ...parts.map((p, n) => ({ ...sec(p.name, p.text || ''), dir, ...(n ? {} : { id }) })));
    }
  }),
  /**
   * Write new text into several sections in one undo step. items: [{ id, was, text }].
   * A section whose text is no longer `was` (the user edited it meanwhile) or that is gone is left alone.
   * said: keys of words that are written the other way for Suno in it (say.js).
   * Returns { done: [ids written], skipped: [ids left alone] }.
   */
  putTexts: (items, said = []) => {
    const secs = get(song).sections, write = [], skipped = [];
    for (const it of items) {
      const x = secs.find(q => q.id === it.id);
      if (x && (x.text || '') === it.text) continue;           // it holds these words already
      if (!x || (it.was != null && (x.text || '') !== it.was)) skipped.push(it.id);
      else write.push(it);
    }
    if (write.length) mutate(s => {
      for (const it of write) s.sections.find(q => q.id === it.id).text = it.text;
      if (said.length) s.said = [...new Set([...(s.said || []), ...said])];
    });
    return { done: write.map(it => it.id), skipped };
  },
  /** put these exact sections (ids, direction) back */
  setSections: sections => mutate(s => { s.sections = sections.map(x => ({ ...x })); }),
  /** extra: { title, artist } — set in the same undo step */
  replaceAll: (sections, style, extra = {}) => mutate(s => {
    s.sections = sections.map(x => sec(x.name, x.text || ''));
    if (style != null) s.style = style;
    if (extra.title) s.title = extra.title;
    if (extra.artist) s.artist = { id: extra.artist.id, name: extra.artist.name, emoji: extra.artist.emoji || '🎧' };
  }),
  /** add sections at the end of the song, in one undo step */
  appendAll: (sections, extra = {}) => mutate(s => {
    for (const x of sections) s.sections.push(sec(nextName(s.sections, x.name), x.text || ''));
    if (extra.title) s.title = extra.title;
    if (extra.artist) s.artist = { id: extra.artist.id, name: extra.artist.name, emoji: extra.artist.emoji || '🎧' };
  }),
};

export const hasContent = derived(song, s =>
  s.sections.some(x => (x.text || '').trim()) || !!(s.style || '').trim());
