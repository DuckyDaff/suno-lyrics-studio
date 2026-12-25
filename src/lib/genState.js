import { get, writable } from 'svelte/store';
import { onOtherTab, persisted, put, roomMakers, saver } from './persist.js';
import { results } from './results.js';

/**
 * State of the ✨ Create tab. It lives outside the component, so switching tabs or reloading keeps it,
 * and it belongs to one song: opening another song puts this form and result aside and brings that
 * song's own back (session.js calls switchGen).
 */
export const blankMix = () => ({
  verse: { form: '', voice: '' }, chorus: { form: '', voice: '' }, bridge: { form: '', voice: '' },
  intro: { form: '', voice: '' }, outro: { form: '', voice: '' }, notes: '',
});

/** a fresh Create form (used at start and by the reset button) */
export const genDefaults = () => ({
  idea: '', form: 'pop song', language: 'Hebrew', rhyme: 'auto', persona: '', length: 'normal',
  useStructure: false, useStyle: true, extra: '',
  mixOn: false, mix: blankMix(),
  musicOn: false, music: { bpm: '', sig: '4/4', linesPerBar: 'auto', bars: [] },
  output: '', outMode: '', usage: null,   // the lyrics written last: outMode 'song' | 'wild'
  fix: null,            // last "prepare for Suno" pass: { before, changes }
  applied: true,        // false = these lyrics were not put in the editor yet
  at: 0,                // when they were asked for
  prev: null,           // the result before this one (results.js)
  titles: '', art: '',  // title ideas and cover art direction: apart from the lyrics, so they never replace them
  songId: '',           // the song this form belongs to
  artistId: null,       // the artist picked for it, when it is not the song's own ('' = none)
  usedIdea: '',         // the idea lyrics were last written from
  cleared: '',          // an idea that was cleared, or left behind with another song: one click brings it back
  touched: 0,           // when it was last changed: of two copies (two tabs) the later one counts
});

/** a result saved by an older version kept titles and cover art in the place of the lyrics */
function upgrade(s) {
  if (s.outMode === 'titles') return { ...s, titles: s.output, output: '', outMode: '' };
  if (s.outMode === 'cover') return { ...s, art: s.output, output: '', outMode: '' };
  return s;
}
export const { resultOf, aside, bringBack, swap } = results(['output', 'outMode', 'usage', 'fix', 'applied']);
/** the app was closed before a rewrite had any words: the result before it comes back */
const settled = s => ({ ...s, ...(bringBack(s) || {}) });

const GEN = 'melodraft_v2_gen';
const store = persisted(GEN, genDefaults());
store.update(s => settled(upgrade(s)));
const now = s => ({ ...s, touched: Date.now() });
export const genState = { subscribe: store.subscribe, set: s => store.set(now(s)), update: f => store.update(s => now(f(s))) };

/** back to an empty Create form (the song itself, its lyrics and Style, are not touched). The result can still be brought back (↩) */
export function resetGen() { genState.update(s => ({ ...genDefaults(), songId: s.songId, prev: (s.output || '').trim() ? resultOf(s) : s.prev })); }

export function setGen(patch) { genState.update(s => ({ ...s, ...patch })); }

/** abort controller of the generation currently streaming (survives tab switches) */
export const genAbort = { current: null };
/** what the Create tab is doing now, and for which song: { songId, mode, step: 'write' | 'fix' | 'nikud', prog } | null */
export const genRun = writable(null);
/** why the last one failed: { songId, code, detail } | null (kept here, so it is still there when the tab is opened again) */
export const genErr = writable(null);

/** lyrics that were written and not put in the editor */
export const isPending = g => !!(g.output || '').trim() && (g.outMode === 'song' || g.outMode === 'wild') && !g.applied;

/** modes that write lyrics (the others are 'titles' | 'cover' | 'nikud' | 'fix') */
const LYRICS = ['song', 'wild'];
/** are lyrics being written for this song right now? */
export const writingFor = songId => { const r = get(genRun); return r?.songId === songId && LYRICS.includes(r.mode); };

/* ── one form per song ───────────────────────────────────────────────── */
const KEY = 'melodraft_v2_gen_songs', DRAFT = 'melodraft_v2_gen_draft';
const MAX = 30;                      // forms kept on this device; one with lyrics that are not in a song is always kept
const PREFS = ['form', 'language', 'rhyme', 'length', 'useStyle'];   // habits, not part of one song

/** songId → { at, gen, song? } — song: the song itself, when it was left before it had any content (it is not in the library) */
let stash = (() => { try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch { return {}; } })();
for (const e of Object.values(stash)) e.gen = settled({ ...genDefaults(), ...e.gen });
const writeStash = () => put(KEY, stash);
const saveStash = saver(writeStash, 400);

const waits = g => isPending(g) || (!!g.prev && isPending(g.prev));
/** did the user fill in anything here? */
const filled = g => [g.idea, g.output, g.titles, g.art, g.persona, g.extra].some(x => (x || '').trim()) || !!g.prev || g.mixOn || g.musicOn || !!g.artistId;
const worthKeeping = g => waits(g) || filled(g) || g.artistId != null;

/** the form of a song, whether it is on screen or put aside (null when there is none) */
export const genOf = songId => { const g = get(genState); return g.songId === songId ? g : stash[songId]?.gen || null; };
/** the song kept with a form that was put aside, when it is not in the library */
export const leftSong = songId => stash[songId]?.song || null;
export const stashedIds = () => Object.keys(stash);

/** update the form of a song, also when another song is open (a generation that is still running) */
export function setGenOf(songId, patch) {
  if (get(genState).songId === songId) return setGen(patch);
  if (!stash[songId]) return;
  stash[songId] = { ...stash[songId], at: Date.now(), gen: now({ ...stash[songId].gen, ...patch }) };
  saveStash();
}

/* ── the app in two tabs: neither may write its older copy over what was written in the other ── */
/** is form a later than form b? What is being written in this tab right now is always the later one */
const later = (a, b) => get(genRun)?.songId !== a.songId && (!b || (a.touched || 0) > (b.touched || 0));
const lookGen = onOtherTab(GEN, s => {
  const v = Object.keys(genDefaults()).every(k => k in s) ? s : { ...genDefaults(), ...s };
  const cur = get(genState);
  if (!v.songId) return;
  if (v.songId === cur.songId) return store.set(later(v, cur) ? v : cur);        // (an older copy there: this one is saved again)
  if (!worthKeeping(v) || !later(v, stash[v.songId]?.gen)) return;
  stash[v.songId] = { ...stash[v.songId], at: Date.now(), gen: v };
  saveStash();
});
const lookStash = onOtherTab(KEY, o => {
  for (const [id, e] of Object.entries(o)) {
    if (!e?.gen) continue;
    const cur = get(genState);
    if (id !== cur.songId) { if (later(e.gen, stash[id]?.gen)) stash[id] = e; }
    else if (later(e.gen, cur)) store.set({ ...genDefaults(), ...e.gen, songId: id });
  }
});

/* ── forms of songs that were never saved wait as drafts for the next new songs, the newest first ── */
const MAX_DRAFTS = 5;
const drafts = () => { try { const l = JSON.parse(localStorage.getItem(DRAFT) || '[]'); return Array.isArray(l) ? l.filter(d => d?.gen) : []; } catch { return []; } };
const addDraft = d => put(DRAFT, [d, ...drafts().filter(x => x.songId !== d.songId)].slice(0, MAX_DRAFTS));
/** the draft of this song is used up */
export function dropDraft(songId) { const l = drafts(); if (l.some(d => d.songId === songId)) put(DRAFT, l.filter(d => d.songId !== songId)); }
/** ↩ restore: a cleared idea; the idea of a draft comes with what was filled in around it, where nothing is filled in here */
export function restoreCleared() {
  const g = get(genState), d = drafts().find(x => x.gen.idea === g.cleared), from = d?.gen, patch = { idea: g.cleared, cleared: '' };
  if (from) {
    for (const k of ['persona', 'extra', 'titles', 'art']) if (!(g[k] || '').trim()) patch[k] = from[k] || '';
    if (from.mixOn && !g.mixOn) Object.assign(patch, { mixOn: true, mix: from.mix });
    if (from.musicOn && !g.musicOn) Object.assign(patch, { musicOn: true, music: from.music, useStructure: from.useStructure });
    const free = !g.prev && !(g.output || '').trim();
    if (from.prev && free) patch.prev = from.prev;
    if (!from.prev || free) dropDraft(d.songId);          // a closed result that has no place here keeps waiting
  }
  setGen(patch);
}

/**
 * Another song is open now: put this form aside and show that song's own.
 * fresh:  the song that opens is a new, empty one.
 * carry:  true = the user pressed "new song": an idea or lyrics that are not in any song yet move along to it.
 *         'apart' = the new song brings its own idea: nothing moves along.
 * orphan: the song that is left, when it is not in the library (it never had any content). Nobody can go back
 *         to it, so its form moves along to a new song, or waits as a draft.
 * artistId: the artist picked for the song that is left (see genDefaults).
 * Returns { carried, known, drafted }: whether this form moved along, whether the opened song had a form, and
 * whether it got the waiting draft.
 */
export function switchGen(toId, { fresh = false, carry = false, orphan = null, artistId = null } = {}) {
  lookGen(); lookStash();
  const cur = { ...get(genState), artistId };
  if (cur.songId === toId) return { carried: true, known: true, drafted: false };
  const loose = (cur.idea || '').trim() && cur.idea !== cur.usedIdea ? cur.idea : '';
  const runId = get(genRun)?.songId, running = runId === cur.songId;
  const known = !!stash[toId], wait = isPending(cur);
  const mayMove = fresh && !known && !running && carry !== 'apart';
  const waiting = drafts()[0] || null;
  let draft = mayMove && carry && !filled(cur) ? waiting : null;
  const whole = mayMove && !!orphan && !draft, carried = whole || (mayMove && carry && !draft && (wait || !!loose));
  // lyrics that wait make a real song of it, and the form stays with that one (session.js)
  if (orphan && !carried && !(wait && !running) && filled(cur)) {
    addDraft({ songId: cur.songId, gen: { ...cur, usage: null, ...(running ? { output: '', outMode: '', fix: null, applied: true, prev: null } : {}) } });
  }
  if (!known && !carried && mayMove && carry && !draft && !orphan) draft = waiting;
  let next;
  if (known) next = runId === toId ? stash[toId].gen : settled(stash[toId].gen);
  else if (carried) next = whole ? cur : { ...cur, titles: '', art: '', ...(wait ? {} : { output: '', outMode: '', usage: null, fix: null, prev: null }) };
  else if (draft) { next = { ...genDefaults(), ...draft.gen }; dropDraft(draft.songId); }
  else next = { ...genDefaults(), ...Object.fromEntries(PREFS.map(k => [k, cur[k]])), cleared: loose };
  if (!(next.idea || '').trim() && !next.cleared) next = { ...next, cleared: drafts().find(d => (d.gen.idea || '').trim())?.gen.idea || '' };
  const kept = carried ? { ...cur, applied: true } : cur;
  if (cur.songId) {
    if (running || (orphan ? isPending(kept) : worthKeeping(kept))) stash[cur.songId] = { at: Date.now(), gen: { ...kept }, ...(orphan ? { song: orphan } : {}) };
    else delete stash[cur.songId];
  }
  delete stash[toId];
  stash = Object.fromEntries(Object.entries(stash).sort((a, b) => b[1].at - a[1].at)
    .filter(([id, e], n) => n < MAX || waits(e.gen) || id === runId));
  writeStash();
  // (not a change by the user: a later copy in another tab still counts)
  store.set({ ...next, songId: toId, ...(carried || draft ? { touched: Date.now() } : {}) });
  return { carried, known, drafted: !!draft };
}
export function dropGen(songId) { if (stash[songId]) { delete stash[songId]; saveStash(); } }
/* storage is full: give up the forms that hold nothing but settings and results already used */
roomMakers.push(() => { stash = Object.fromEntries(Object.entries(stash).filter(([id, e]) => waits(e.gen) || id === get(genRun)?.songId)); try { localStorage.setItem(KEY, JSON.stringify(stash)); } catch {} });
