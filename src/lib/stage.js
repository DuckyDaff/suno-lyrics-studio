/**
 * The new design: where the user is. A song has five stages (idea, sound, words, suno, master), and the song itself
 * stays on screen next to them. The library, Gala's ideas and the settings are the `view` of ui.js.
 */
import { derived, get, writable } from 'svelte/store';
import { tick } from 'svelte';
import { song } from './song.js';
import { settings } from './settings.js';
import { view, wsTab, mobileTab, isPhone, activeSectionId, homographs } from './ui.js';
import { genState, isPending } from './genState.js';
import { coverState, coverStep } from './coverState.js';
import { lyricRun, bpmOf } from './create.js';
import { source, coverHere } from './coverRun.js';
import { pending } from './pending.js';
import { newSong, saveVersion } from './songs.js';
import { carryToNewSong } from './session.js';
import { hasText, todo } from './songTools.js';
import { outgoing } from './send.js';
import { rhythmProfile } from './sunoFix.js';
import { unvocalizedWords } from './hebrew/nikud.js';
import { buildLyrics } from './suno.js';
import { blocksOf } from './strip.js';
import { lang, t } from './i18n.js';
import { toast } from './toast.js';

const tr = (key, vars) => get(t)(key, vars);
const wordsIn = s => s.sections.some(x => (x.text || '').trim());

export const STAGES = ['idea', 'sound', 'words', 'suno', 'master'];
export const stage = writable(wordsIn(get(song)) || get(pending) ? 'words' : 'idea');
/** the idea stage: a new song, or a cover of an existing one */
export const mode = writable(get(pending)?.kind === 'cover' ? 'cover' : 'new');
/** what the song side shows: the song, or what Claude just wrote */
export const pane = writable(get(pending) ? 'new' : 'song');
/** the library opens inside the stage: '' | 'tags' */
export const sub = writable('');
/** phone, words stage: the tools instead of the words */
export const tools = writable(false);
/** what is open over the screen: '' | 'song' (title, artist, who sings) | 'write' (how Claude writes) */
export const sheet = writable('');

/* ── moving around ───────────────────────────────────────────── */
export function goStage(k) { sub.set(''); tools.set(false); stage.set(k); view.set('editor'); follow(); }
/** keyboard: the focus moves along with the screen, to the heading of the stage */
async function follow() {
  await tick();
  const a = document.activeElement;
  if (a && a !== document.body && !a.matches('nav > button:focus-visible')) return;
  const h = document.querySelector('.stage h2');
  if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
}
/** where the words were scrolled to: kept when this side is taken down (another stage on a phone, folding) */
export const spot = { song: '', i: 0, off: 0 };
try { Object.assign(spot, JSON.parse(localStorage.getItem('melodraft_spot'))); } catch {}
globalThis.document?.addEventListener('visibilitychange', () => { if (document.hidden) try { localStorage.setItem('melodraft_spot', JSON.stringify(spot)); } catch {} });
/** a song was opened: its words, or the idea when nothing is written in it yet */
export function enterSong() {
  goStage(wordsIn(get(song)) || get(pending) ? 'words' : 'idea');
  mode.set(get(pending)?.kind === 'cover' ? 'cover' : 'new');
}
/** the Create form, in either design */
export function goCreate() { wsTab.set('ai'); mobileTab.set('ai'); goStage('idea'); mode.set('new'); }
/** the Cover form with this song in it, in either design */
export function coverSong(id) {
  coverState.update(c => ({ ...c, source: 'library', songId: id }));
  wsTab.set('cover'); mobileTab.set('cover'); goStage('idea'); mode.set('cover');
}
export function startSong() {
  carryToNewSong(); newSong(); homographs.set(new Map());
  enterSong(); toast(tr('toastNew'), 'success');
}
export function snapVersion() { saveVersion() ? toast(tr('toastVersionSaved'), 'success') : toast(tr('toastEmpty'), 'error'); }

/** show a section of the song, and mark it */
export async function showSection(id) {
  pane.set('song'); activeSectionId.set(id);
  if (get(isPhone)) goStage('words');
  await tick();
  document.querySelector(`textarea[data-sec="${id}"]`)?.closest('article')?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
/** the section a note of the check is about */
export const sectionNamed = name => get(song).sections.find(s => s.name === name || (s.text || '').includes(`[${name}]`)) || null;

/* ── what Claude wrote: next to the song, until it is put in it ── */
/** which result there is to show: 'gen' | 'cover' | '' */
export const fresh = derived([genState, lyricRun, coverState, coverHere, mode, pending], ([g, run, c, step, m, p]) => {
  // what is being written, then what waits to be used, and only then what is left from before
  if (run) return 'gen';
  if (step) return 'cover';
  if (p) return p.kind;
  return m === 'cover' && (c.output || '').trim() ? 'cover' : (g.output || '').trim() ? 'gen' : '';
});
/** are there words that are not in the song yet? */
export const waiting = derived([pending, fresh, genState], ([p, f, g]) => (f === 'gen' ? isPending(g) || !!p?.writing : p?.kind === 'cover'));

/* ── what every stage has to say about itself ────────────────── */
/** what is left to fix in the words. Bare Hebrew words count only for someone who works with nikud */
export const left = derived([todo, settings], ([d, set]) => { const bare = set.autoNikud ? d.bare : 0; return { long: d.long, bare, n: (d.long ? 1 : 0) + (bare ? 1 : 0) }; });
/** the sections it is left in: { long: [ids], bare: [ids] } */
export const leftIn = derived([song, left], ([s, l]) => {
  if (!l.n) return { long: [], bare: [] };
  const has = f => s.sections.filter(x => (x.text || '').trim() && f(x)).map(x => x.id);
  return {
    long: l.long ? has(x => rhythmProfile(buildLyrics({ sections: [x] })).some(p => p.long.some(Boolean))) : [],
    bare: l.bare ? has(x => unvocalizedWords(x.text.replace(/^\s*\[[^\]\n]*\]\s*$/gm, '')).length) : [],
  };
});
export const blocks = derived([song, lang], ([s, l]) => blocksOf(s.sections, l));

const first = (s, n) => { const x = (s || '').trim().split('\n')[0]; return x.length > n ? x.slice(0, n).trim() + '…' : x; };
/** stage → { parts: [short texts], dot: something needs attention } */
export const says = derived([genState, song, mode, source, left, hasText, outgoing, pending, blocks, lyricRun, coverHere, t, settings], ([g, s, m, src, l, has, o, p, b, run, step, $t, set]) => {
  const bars = b.reduce((n, x) => n + x.bars, 0), bpm = bpmOf(s.style);
  const style = first((s.style || '').split(',')[0], 34);
  const words = [];
  if (run || step) words.push($t('stWriting'));
  else if (p) words.push($t('stFresh'));
  else if (!has) words.push($t('stNoWords'));
  else {
    if (l.long) words.push($t('stLong', { n: l.long }));
    if (l.bare) words.push($t('stBare', { n: l.bare }));
    if (!l.n) words.push($t('stWordsOk'));
  }
  const errs = o.issues.filter(i => i.level === 'err').length;
  return {
    idea: { parts: [m === 'cover' ? $t('stCoverOf') + (src.title ? ' ' + first(src.title, 30) : '') : first(g.idea, 60) || $t('stNoIdea')], dot: false },
    sound: { parts: style ? [style, bpm && bpm + ' BPM', bars && $t('stBars', { n: bars })].filter(Boolean) : [$t('stNoStyle')], dot: false },
    words: { parts: words, dot: !run && !step && (!!p || !!l.n) },
    suno: { parts: [p ? $t('stFreshWait') : !has ? $t('stNothing') : errs ? $t('stErrs', { n: errs }) : o.issues.length ? $t('stNotes', { n: o.issues.length }) : $t('stReady')], dot: !!errs || o.status === 'over' },
    master: { parts: [$t(set.deskUrl ? 'maOn' : 'maNot')], dot: false },
  };
});

/* ── the screen follows what happens ─────────────────────────── */
let openId = get(song).id, wrote = false, covered = false;
song.subscribe(s => {
  if (s.id === openId) return;
  openId = s.id;
  // (session.js puts the form of the song that opened in its place first)
  queueMicrotask(() => { const p = get(pending); pane.set(p ? 'new' : 'song'); mode.set(p?.kind === 'cover' ? 'cover' : 'new'); sub.set(''); activeSectionId.set(null); });
});
/** words are being written: they are what the screen shows */
export function watchWords() { pane.set('new'); if (get(isPhone)) goStage('words'); }
lyricRun.subscribe(r => { const on = r?.mode === 'song' || r?.mode === 'wild'; if (on && !wrote) watchWords(); wrote = on; });
coverStep.subscribe(s => { const on = s === 'write'; if (on && !covered) watchWords(); covered = on; });
/** the question before copy or send was answered: from here on it is about the song */
const outs = () => get(genState).output + '\n' + get(coverState).output;
let asked = !!get(pending), was = outs();
// (another result on screen is not an answer: ↩ the one before it)
pending.subscribe(p => { const o = outs(); if (asked && !p && o === was) pane.set('song'); asked = !!p; was = o; });
fresh.subscribe(f => { if (!f) pane.set('song'); });
/** the new words went into the song */
export function landed() { spot.song = ''; pane.set('song'); if (get(view) === 'editor') goStage('words'); }
