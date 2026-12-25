/**
 * Everything the Cover form can do: take an existing song (library / pasted / idea) and re-imagine it.
 * Outside the components for the same reason as create.js: the form and the result can sit in different places.
 */
import { derived, get, writable } from 'svelte/store';
import { song } from './song.js';
import { songList } from './songs.js';
import { insertCover } from './pending.js';
import { settleCover } from './session.js';
import { settings } from './settings.js';
import { coverState, coverStep, coverAbort, coverErr, setCover, resetCover, aside, bringBack, swap, resultOf } from './coverState.js';
import { recipe as getRecipe, touch as getTouch } from './coverRecipes.js';
import { GENRES } from './data/genres.js';
import { generate, busy, orAbort } from './ai.js';
import { parseWild, parseLines } from './lyricsParse.js';
import { buildLyrics } from './suno.js';
import { nikudLyrics, unvocalizedWords, HEBREW_RE } from './hebrew/nikud.js';
import { soften } from './hebrew/say.js';
import { copyText } from './clipboard.js';
import { toast } from './toast.js';
import { errMsg, failMsg } from './aiError.js';
import { t } from './i18n.js';
import { ORIGINAL } from './data/languages.js';
import { runSunoFix } from './sunoFix.js';

const tr = (key, vars) => get(t)(key, vars);

/** how many places on screen show the cover and its errors now; with none, a failure is told in a message */
export const watching = { cover: 0 };

/** the words of a song, and not the way they are written for Suno (מְחַקֶּה is not "imitates") */
const wordsOf = s => { const l = buildLyrics(s); return soften(l, { said: s.said || [] }); };

export const ideasBusy = writable(false);
/** the song (or text) the cover is made from */
export const source = derived([coverState, songList], ([c, lib]) => {
  const s = c.source === 'library' ? lib.find(x => x.id === c.songId) || null : null;
  const title = c.source === 'library' ? s?.title || '' : c.source === 'paste' ? c.title : '';
  const lyrics = c.source === 'library' ? (s ? wordsOf(s) : '') : c.source === 'paste' ? c.lyrics : '';
  return { song: s, title, lyrics, has: c.source === 'idea' ? !!c.idea.trim() : !!lyrics.trim(),
    second: lib.find(x => x.id === c.secondId) || null };
});
/** the song that is open while the cover is worked on */
const runFor = writable('');
/** what is being done to the cover, when it is for the song on screen ('' = nothing, or for another song) */
export const coverHere = derived([coverStep, runFor, song], ([step, id, s]) => (id === s.id ? step : ''));
/** why the last cover of the song on screen was not written */
export const coverFail = derived([coverErr, runFor, song], ([e, id, s]) => (id === s.id ? e : ''));
export const cover = derived(coverState, c => (c.outMode === 'cover' ? parseWild(c.output) : { title: '', style: '', lyrics: '' }));
export const dirs = derived(coverState, c => parseLines(c.dirs));
/** Hebrew words of the cover that still have no nikud */
export const bare = derived([coverState, coverStep], ([c, step]) => (!step && c.outMode === 'cover' ? unvocalizedWords(parseWild(c.output).lyrics).length : 0));

function fields(mode) {
  const c = get(coverState), src = get(source), r = getRecipe(c.recipe), tc = getTouch(c.touch);
  const label = c.targetText.trim() || GENRES.find(g => g.id === c.targetFamily)?.label || '';
  return {
    mode, model: get(settings).aiModel === 'fast' ? 'fast' : 'quality',
    idea: c.source === 'idea' ? c.idea : '',
    srcTitle: src.title, srcLyrics: src.lyrics, srcStyle: src.song?.style || '',
    secondTitle: r.needsSecond ? src.second?.title || '' : '', secondLyrics: r.needsSecond && src.second ? wordsOf(src.second) : '',
    recipe: r.prompt, target: r.needsTarget ? label : c.targetText.trim(), touchRule: tc.prompt, keepWords: c.touch === 'keep',
    // "Original language" = keep whatever the song is written in, no translation
    targetLanguage: c.language === ORIGINAL ? 'the same language as the original song (do not translate; keep its dialect and slang)'
      : r.needsLang ? c.language : (c.language !== 'Hebrew' ? c.language : ''),
    language: c.language === ORIGINAL ? 'the language of the original song' : c.language, topic: r.needsTopic ? c.topic : '', notes: c.notes,
    // the server's default context (current song lyrics) must not leak into the cover
    lyrics: src.lyrics, title: src.title, style: '',
  };
}

export function stop() { coverAbort.current?.abort(); }
export async function run() {
  if (get(coverStep)) return stop();
  if (get(busy)) return;
  if (!get(source).has) return toast(tr('cvNoSource'), 'error');
  coverErr.set('');
  const voice = get(song).voice || '', set = get(settings), songId = get(song).id;
  // the cover before this one is kept (↩), and comes back by itself when nothing new was written
  setCover({ ...aside(get(coverState)), output: '', outMode: 'cover', fix: null, applied: false, at: Date.now(), forSong: songId });
  const ctrl = coverAbort.current = new AbortController(); runFor.set(songId); coverStep.set('write');
  try {
    const r = await generate(fields('coverSong'), (_, full) => setCover({ output: full }), { signal: ctrl.signal });
    let text = r.text;
    if (set.autoSunoFix && HEBREW_RE.test(text) && !ctrl.signal.aborted) {
      setCover({ output: text });
      try { text = await fixCover(text, ctrl.signal); }
      catch (e) { if (e.code !== 'aborted') toast(failMsg('fxFail', e), 'error', 6000); }
    }
    setCover({ output: text });
    if (set.autoNikud && HEBREW_RE.test(text) && !ctrl.signal.aborted) { coverStep.set('nikud'); try { text = await orAbort(nikudLyrics(text, null, voice), ctrl.signal); } catch {} }
    setCover({ output: text });
  } catch (e) {
    if (e.partial) setCover({ output: e.partial });
    if (e.code !== 'aborted') {
      const msg = errMsg(e.code);
      coverErr.set(msg + (e.detail ? ' — ' + e.detail : ''));
      if (!watching.cover || get(song).id !== songId) toast(msg + (bringBack(get(coverState)) ? '. ' + tr('genBack') : ''), 'error', 6000);
    }
  }
  finally {
    const c = get(coverState);
    if (!c.output.trim()) setCover(bringBack(c) || { outMode: '', applied: true });
    coverAbort.current = null; coverStep.set('');
    settleCover(songId);
  }
}
/** ↩ the cover before this one (press again to go forward) */
export function swapPrev() { const c = get(coverState); if (c.prev && !get(coverStep)) setCover(swap(c)); }
/** 6 directions: shown next to the cover, never instead of it */
export async function suggest() {
  if (get(ideasBusy) || get(busy) || get(coverStep)) return;
  if (!get(source).has) return toast(tr('cvNoSource'), 'error');
  const before = get(coverState).dirs;
  ideasBusy.set(true); setCover({ dirs: '' });
  try { const r = await generate({ ...fields('coverIdeas'), model: 'fast' }, (_, full) => setCover({ dirs: full })); setCover({ dirs: r.text }); }
  catch (e) { if (before.trim()) setCover({ dirs: before }); if (e.code !== 'aborted') toast(errMsg(e.code), 'error', 6000); }
  finally { ideasBusy.set(false); }
}
export function useIdea(line) { setCover({ recipe: 'free', notes: line, dirs: '' }); toast(tr('cvUseIdea'), 'success'); }

/* ── prepare for Suno: spelling for Suno, and the original song's line lengths ── */
async function fixCover(full, signal) {
  const c = get(coverState), w = parseWild(full);
  coverStep.set('fix');
  const r = await runSunoFix(w.lyrics || full, {
    keepWords: c.touch === 'keep', srcLyrics: c.touch === 'rewrite' ? '' : get(source).lyrics,
    style: w.style, form: '', language: c.language === ORIGINAL ? '' : c.language,
  }, { signal });
  setCover({ fix: { before: full, changes: r.changes } });
  return `TITLE: ${w.title}\nSTYLE: ${w.style}\n\n${r.lyrics}`;
}
export async function fixOut() {
  if (get(busy) || get(coverStep)) return;
  const ctrl = coverAbort.current = new AbortController(); runFor.set(get(song).id);
  try {
    const was = get(coverState).output, voice = get(song).voice || '';
    let text = await fixCover(was, ctrl.signal);
    if (get(settings).autoNikud && HEBREW_RE.test(text)) { coverStep.set('nikud'); try { text = await orAbort(nikudLyrics(text, null, voice), ctrl.signal); } catch {} }
    setCover({ output: text, ...(text !== was ? { applied: false, forSong: get(song).id, at: Date.now() } : {}) });
    toast(tr('fxDone'), 'success');
  } catch (e) { if (e.code !== 'aborted') toast(failMsg('fxFail', e), 'error', 6000); }
  finally { coverAbort.current = null; coverStep.set(''); }
}
export function revertFix() { const c = get(coverState); if (!c.fix?.before) return; setCover({ output: c.fix.before, fix: null, applied: false, forSong: get(song).id, at: Date.now() }); }
export async function vocalize() {
  if (get(coverStep)) return;
  const ctrl = coverAbort.current = new AbortController(); runFor.set(get(song).id);
  coverStep.set('nikud');
  try { const w = parseWild(get(coverState).output); const l = await orAbort(nikudLyrics(w.lyrics), ctrl.signal); if (l !== w.lyrics) setCover({ output: `TITLE: ${w.title}\nSTYLE: ${w.style}\n\n${l}`, applied: false, forSong: get(song).id, at: Date.now() }); } catch {}
  coverAbort.current = null; coverStep.set('');
}

/** ↺ reset: an empty Cover form and no result */
export function resetAll() {
  if (get(busy) || get(ideasBusy) || get(coverStep) || !confirm(tr('resetConfirmCover'))) return;
  resetCover(); coverErr.set('');
  toast(tr('resetDone'), 'success');
}
/** save it as a new song (the original is not touched). Returns the number of parts */
export function applyNew() {
  const n = insertCover();
  n ? toast(tr('cvSaved'), 'success') : toast(tr('toastNothing'), 'error');
  return n;
}
/** put it over the open song */
export function applyReplace() {
  if (!get(cover).lyrics.trim()) { toast(tr('toastNothing'), 'error'); return 0; }
  if (!confirm(tr('cvReplaceConfirm'))) return 0;
  const n = insertCover({ replace: true });
  toast(tr('toastReplacedLyrics', { n }), 'success', 4000);
  return n;
}
export async function copyOut() { const w = get(cover); (await copyText([w.style, w.lyrics].filter(Boolean).join('\n\n'))) ? toast(tr('toastAllCopied'), 'success') : toast(tr('toastCopyFail'), 'error'); }
export function clearOut() { setCover({ output: '', outMode: '', fix: null, applied: true, prev: resultOf(get(coverState)) }); }
