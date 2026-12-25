/**
 * Everything the "write a song" form can do: write lyrics, titles and cover art direction, prepare and
 * vocalize the result, put it in the song. It lives outside the components, so the form, the sound and the
 * result can sit in different places on the screen (and in both designs) and still be one thing.
 */
import { derived, get, writable } from 'svelte/store';
import { song, actions } from './song.js';
import { settings, setSetting } from './settings.js';
import { t } from './i18n.js';
import { toast } from './toast.js';
import { errMsg, failMsg } from './aiError.js';
import { generate, busy, orAbort } from './ai.js';
import { nikudLyrics, unvocalizedWords, HEBREW_RE } from './hebrew/nikud.js';
import { soften } from './hebrew/say.js';
import { genState, setGen, setGenOf, genOf, genRun, genErr, blankMix, genAbort, resetGen, isPending, aside, bringBack, swap, resultOf } from './genState.js';
import { insertGen } from './pending.js';
import { settleLeft } from './session.js';
import { voiceOf } from './songs.js';
import { parseWild, parseLines, parseCover } from './lyricsParse.js';
import { copyText } from './clipboard.js';
import { enforceStructure, sunoTag } from './structure.js';
import { runSunoFix } from './sunoFix.js';
import { tagSong } from './artists.js';
import { genreHint } from './genreHint.js';

const tr = (key, vars) => get(t)(key, vars);

export const RHYMES = ['auto', 'AABB', 'ABAB', 'ABCB', 'AAAA', 'free verse'];
export const VOICES = ['male rapper', 'female rapper', 'two rappers trading bars', 'male singer', 'female singer', 'male & female duet',
  'male cantor (chazan)', 'female opera soprano', 'male opera tenor', 'children choir', 'gospel choir', 'kid singer',
  'robotic vocoder voice', 'whispering narrator', 'elderly storyteller', 'crowd chant'];
export const MIX_SLOTS = [['verse', 'aiSlotVerse'], ['chorus', 'aiSlotChorus'], ['bridge', 'aiSlotBridge'], ['intro', 'aiSlotIntro'], ['outro', 'aiSlotOutro']];
const RHYTHMIC = ['rap / hip-hop', 'trap', 'drill', 'spoken word', 'punk', 'reggaeton'];
const MELODIC  = ['hasidic', 'opera', 'gospel', 'mizrahi', 'piyyut / religious', 'children\'s song', 'synthwave', 'ballad', 'musical theatre', 'k-pop', 'country', 'metal'];
const RAP_V  = ['male rapper', 'female rapper', 'two rappers trading bars'];
const SING_V = ['female singer', 'male singer', 'male cantor (chazan)', 'female opera soprano', 'male opera tenor', 'children choir', 'gospel choir', 'kid singer'];

/* ── what is going on ────────────────────────────────────────── */
const isLyrics = mode => mode === 'song' || mode === 'wild';
export const isExtra = mode => mode === 'titles' || mode === 'cover';
/** what is running for the song on screen (a run of another song goes on by itself) */
export const mine = derived([genRun, song], ([r, s]) => (r?.songId === s.id ? r : null));
export const working = derived([busy, genRun], ([b, r]) => b || !!r);
/** the run that works on the lyrics (not on titles or cover art) */
export const lyricRun = derived(mine, m => (m && m.mode !== 'titles' && m.mode !== 'cover' ? m : null));
/** the last failure for the song on screen: { text, detail } | null */
export const genFail = derived([genErr, song, t], ([e, s]) => (e && e.songId === s.id ? { text: errMsg(e.code), detail: e.detail, mode: e.mode } : null));

/* ── the result ──────────────────────────────────────────────── */
export const wild = derived(genState, g => (g.outMode === 'wild' ? parseWild(g.output) : null));
const lyricsOf = g => (g.outMode === 'wild' ? parseWild(g.output).lyrics ?? '' : g.output);
/** the lyrics of the result, without the title and Style of a "wild idea" */
export const shown = derived(genState, lyricsOf);
/** Hebrew words of the result that still have no nikud */
export const bare = derived([genState, lyricRun], ([g, r]) => (!r && isLyrics(g.outMode) ? unvocalizedWords(lyricsOf(g)).length : 0));
export const titles = derived(genState, g => parseLines(g.titles));
export const art = derived(genState, g => parseCover(g.art));
export const COVER_ROWS = [['main', 'aiCoverMain'], ['negative', 'aiCoverNegative'], ['photo', 'aiCoverPhoto'], ['illustrated', 'aiCoverIllustrated'], ['minimal', 'aiCoverMinimal'], ['gemini', 'aiCoverGemini'], ['text', 'aiCoverText']];

/** how many places on screen show the result and its errors now; with none, a failure is told in a message */
export const watching = { gen: 0 };

/** the run ended after its song was left: the lyrics there must stay reachable */
function left(r) { if (get(song).id !== r.songId) settleLeft(r.songId); }
/* a run belongs to one song, whichever song is open when it ends */
function begin(mode, step = 'write') {
  const ctrl = new AbortController(), songId = get(song).id, first = get(song).voice || '';
  genAbort.current = ctrl; genRun.set({ songId, mode, step, prog: '' });
  return {
    ctrl, songId, mode, get voice() { return voiceOf(songId) ?? first; },
    step: (s, prog = '') => { if (genAbort.current === ctrl) genRun.set({ songId, mode, step: s, prog }); },
    end: () => { if (genAbort.current === ctrl) { genAbort.current = null; genRun.set(null); } },
  };
}
const taken = () => get(busy) || !!get(genRun);
export function stop() { genAbort.current?.abort(); }

/** a failed run: shown above the result, and as a message when the result is not on screen (back: the result before it returned) */
function failed(r, e, back = false) {
  const code = e.code || 'api_error';
  genErr.set({ songId: r.songId, mode: r.mode, code, detail: (e.detail || (code === 'api_error' ? e.message : '') || '').slice(0, 160) });
  if (get(song).id !== r.songId) toast(tr('genFailedLeft'), 'error', 5000);
  // (in the new design titles and cover art are asked for away from the lyrics, so it is told where the user is)
  else if (!watching.gen || (isExtra(r.mode) && get(settings).design !== 'classic')) toast(errMsg(code) + (back ? '. ' + tr('genBack') : ''), 'error', 6000);
}

async function vocalize(text, run) {
  run.step('nikud');
  try { return await orAbort(nikudLyrics(text, (d, n) => run.step('nikud', n > 1 ? `${d}/${n}` : ''), run.voice), run.ctrl.signal); }
  catch (e) { if (e.code !== 'aborted') toast(tr('toastNikudFail'), 'error'); return text; }
}
export async function vocalizeOut() {
  if (taken()) return;
  const r = begin('nikud', 'nikud'), was = get(genState).output;
  try {
    const text = await vocalize(was, r);
    if (r.ctrl.signal.aborted) return;
    if (genOf(r.songId)?.output !== was) return toast(tr('resultChanged'), 'error', 5000);
    if (text !== was) setGenOf(r.songId, { output: text, applied: false });
    const n = unvocalizedWords(text).length;
    toast(n ? tr('aiNikudPartial', { n }) : tr('toastNikudDone'), n ? 'error' : 'success');
  } finally { r.end(); left(r); }
}

/* ── ideas for the brief ─────────────────────────────────────── */
export const ideas = writable([]);
export const ideasBusy = writable(false);
export async function suggestIdeas() {
  if (get(ideasBusy)) return;
  ideasBusy.set(true); ideas.set([]);
  const g = get(genState), songId = get(song).id;
  const put = l => { if (get(song).id === songId) ideas.set(l); };
  try {
    const r = await generate({ mode: 'ideas', model: 'fast', idea: g.idea, form: g.form, language: g.language, persona: g.persona, style: g.useStyle ? get(song).style : '' },
      (_, full) => put(parseLines(full)));
    put(parseLines(r.text).slice(0, 3));
  } catch (e) { if (e.code !== 'aborted') toast(errMsg(e.code), 'error', 6000); }
  finally { ideasBusy.set(false); }
}
/* another song: its own ideas list */
let ideasOf = get(song).id;
song.subscribe(s => { if (s.id !== ideasOf) { ideasOf = s.id; ideas.set([]); } });
/** clear the brief; the last cleared text can be brought back until the user types again */
export function clearIdea() { setGen({ idea: '', cleared: get(genState).idea }); ideas.set([]); }
export function useIdea(txt) { setGen({ idea: txt }); ideas.set([]); toast(tr('aiIdeaSet'), 'success'); }

/* ── saved intro signatures ──────────────────────────────────── */
export const savedTags = derived(settings, s => (Array.isArray(s.producerTags) ? s.producerTags : []));
export function saveTag() {
  const v = (get(settings).producerTag || '').trim(); if (!v) return;
  if (!get(savedTags).includes(v)) setSetting('producerTags', [...get(savedTags), v]);
  toast(tr('aiTagSaved'), 'success');
}
export function removeTag(v) { setSetting('producerTags', get(savedTags).filter(x => x !== v)); }

/* ── what is sent ────────────────────────────────────────────── */
const pick = a => a[Math.floor(Math.random() * a.length)];
export function shuffleMix() {
  const flip = Math.random() < 0.25;
  const third = Math.random() < 0.5;
  setGen({ mixOn: true, mix: {
    ...get(genState).mix,
    verse:  { form: pick(flip ? MELODIC : RHYTHMIC), voice: pick(flip ? SING_V : RAP_V) },
    chorus: { form: pick(flip ? RHYTHMIC : MELODIC), voice: pick(flip ? RAP_V : SING_V) },
    bridge: third ? { form: pick([...RHYTHMIC, ...MELODIC]), voice: pick([...RAP_V, ...SING_V, 'crowd chant', 'robotic vocoder voice']) } : { form: '', voice: '' },
  } });
}
export function clearMix() { setGen({ mix: blankMix() }); }
function mixPayload(g) {
  if (!g.mixOn) return {};
  const cast = [...new Set(MIX_SLOTS.map(([k]) => g.mix[k].voice).filter(Boolean))];
  return { mix: { ...g.mix, cast }, blend: true };
}
export const bpmOf = style => (String(style || '').match(/(\d{2,3})\s*BPM/i) || [])[1] || '';
/** the tempo written in the Style of the open song ('' when there is none) */
export const styleBpm = derived(song, s => bpmOf(s.style));
function musicPayload(g) {
  if (!g.musicOn) return {};
  const m = g.music;
  return { music: { bpm: m.bpm || bpmOf(get(song).style), sig: m.sig, linesPerBar: m.linesPerBar === 'auto' ? '' : m.linesPerBar,
    bars: m.bars.filter(r => r.name && r.name.trim()).map(r => ({ ...r, tag: sunoTag(r) })) } };
}
/** the payload every generation shares (lyrics, Style, titles, cover) */
export function buildFields(mode) {
  const g = get(genState), s = get(song);
  const fields = {
    mode, idea: g.idea, form: g.form, language: g.language, rhyme: g.rhyme, persona: g.persona, length: g.length, extra: g.extra,
    style: g.useStyle || mode === 'style' ? s.style : '',
    structure: g.useStructure ? s.sections.map(x => x.name) : null,
    ...mixPayload(g),
    ...musicPayload(g),
  };
  if (g.form && g.form !== 'auto') { const h = genreHint(g.form); if (h) fields.genreHint = h; }
  return fields;
}

/* ── writing ─────────────────────────────────────────────────── */
/** write a song ('song' | 'wild'). The result before it is kept (↩), and comes back by itself when nothing new was written */
export async function run(mode) {
  if (get(mine)) return stop();
  if (taken()) return;
  genErr.set(null);
  const st = get(genState), style = get(song).style, fields = buildFields(mode), set = get(settings);
  const auto = { fix: set.autoSunoFix, nikud: set.autoNikud };
  const r = begin(mode), { signal } = r.ctrl;
  const put = patch => setGenOf(r.songId, patch);
  put({ ...aside(st), output: '', outMode: mode, usage: null, fix: null, applied: false, at: Date.now(), usedIdea: st.idea, cleared: '' });
  let err = null;
  try {
    const res = await generate(fields, (_, full) => put({ output: full }), { signal });
    let text = res.text;
    if (st.musicOn && st.music.bars.length) {
      if (mode === 'wild') { const w = parseWild(text); text = `TITLE: ${w.title}\nSTYLE: ${w.style}\n\n${enforceStructure(w.lyrics, st.music.bars)}`; }
      else text = enforceStructure(text, st.music.bars);
    }
    put({ output: text, usage: res.meta?.usage || null });
    if (auto.fix && HEBREW_RE.test(text) && !signal.aborted) {
      try { const f = await fixText(text, mode, r, { style, form: st.form, language: st.language, music: fields.music }); text = f.output; put(f); }
      catch (e) { if (e.code !== 'aborted') toast(failMsg('fxFail', e), 'error', 6000); }
    }
    if (auto.nikud && HEBREW_RE.test(text) && !signal.aborted) {
      text = await vocalize(text, r);
      if (!signal.aborted) {
        put({ output: text });
        const n = unvocalizedWords(text).length;
        if (n) toast(tr('aiNikudPartial', { n }), 'error', 6000);
      }
    }
  } catch (e) {
    if (e.code !== 'aborted') err = e;
    if (e.partial) put({ output: e.partial });
  } finally {
    const now = genOf(r.songId), back = now && bringBack(now);
    // nothing was written: the results before it return to their places (before the run ends, so the screen stays on them)
    if (now && !now.output.trim()) put({ ...(back || { outMode: '', applied: true }), usedIdea: st.usedIdea });
    r.end();
    if (err) failed(r, err, !!back);
    left(r);
  }
}
/** ↩ the result before this one (press again to go forward) */
export function swapPrev() { const g = get(genState); if (g.prev && !get(mine)) setGen(swap(g)); }

/** title ideas ('titles') or cover art direction ('cover'): shown next to the lyrics, never instead of them */
export async function runExtra(mode) {
  if (get(mine)) return stop();
  if (taken()) return;
  genErr.set(null);
  const g = get(genState), slot = mode === 'titles' ? 'titles' : 'art', before = g[slot];
  const fields = buildFields(mode);
  // about the words just written, when they are not in the editor yet
  if (isPending(g)) {
    const w = get(wild);
    fields.lyrics = soften(lyricsOf(g), { said: [] });
    if (w?.title) fields.title = w.title;
    if (w?.style) fields.style = w.style;
  }
  const r = begin(mode);
  setGen({ [slot]: '' });
  try {
    const res = await generate(fields, (_, full) => setGenOf(r.songId, { [slot]: full }), { signal: r.ctrl.signal });
    setGenOf(r.songId, { [slot]: res.text });
  } catch (e) {
    // the list before it returns; when there was none, what was written until now stays
    if (before.trim()) setGenOf(r.songId, { [slot]: before });
    if (e.code !== 'aborted') failed(r, e);
  } finally { r.end(); left(r); }
}

/* ── prepare the result for Suno ─────────────────────────────── */
async function fixText(full, mode, run, ctx) {
  const w = mode === 'wild' ? parseWild(full) : null;
  run.step('fix');
  const r = await runSunoFix(w ? w.lyrics : full, { keepWords: false, ...ctx, style: w ? w.style : ctx.style, voice: run.voice }, { signal: run.ctrl.signal });
  return { output: w ? `TITLE: ${w.title}\nSTYLE: ${w.style}\n\n${r.lyrics}` : r.lyrics, fix: { before: full, changes: r.changes } };
}
export async function fixOut() {
  if (taken()) return;
  const g = get(genState), r = begin('fix', 'fix'), was = g.output, mode = g.outMode, nikud = get(settings).autoNikud;
  try {
    const f = await fixText(was, mode, r, { style: get(song).style, form: g.form, language: g.language, music: musicPayload(g).music });
    let text = f.output;
    if (nikud && unvocalizedWords(text).length) text = await vocalize(text, r);
    if (genOf(r.songId)?.output !== was) return toast(tr('resultChanged'), 'error', 5000);
    setGenOf(r.songId, { fix: f.fix, ...(text !== was ? { output: text, applied: false } : {}) });
    toast(tr('fxDone'), 'success');
  } catch (e) { if (e.code !== 'aborted') toast(failMsg('fxFail', e), 'error', 6000); }
  finally { r.end(); left(r); }
}
export function revertFix() { const g = get(genState); if (!g.fix?.before) return; setGen({ output: g.fix.before, fix: null, applied: false }); }

/* ── using the result ────────────────────────────────────────── */
/** into the song: over its lyrics, or after them. Returns the number of parts */
export function applyLyrics(replace) {
  const had = get(song).sections.some(x => (x.text || '').trim());
  const n = insertGen({ append: !replace });
  if (!n) { toast(tr('toastNothing'), 'error'); return 0; }
  toast(tr(replace && had ? 'toastReplacedLyrics' : 'toastAppliedLyrics', { n }), 'success', replace && had ? 4000 : 2200);
  return n;
}
export function applyStyle() {
  const g = get(genState), st = g.outMode === 'wild' ? get(wild).style : g.output.trim();
  if (!st) return;
  actions.setStyle(st); tagSong(); toast(tr('aiApplyStyle'), 'success');
}
export function applyTitle(tt) {
  actions.setTitle(tt);
  // a "wild idea" brings its own title: the one just picked wins when it is put in the editor
  const w = get(wild);
  if (w && isPending(get(genState))) setGen({ output: `TITLE: ${tt}\nSTYLE: ${w.style}\n\n${w.lyrics}` });
  toast(tt, 'success');
}
export async function copyOut() { (await copyText(get(shown))) ? toast(tr('toastLyricsCopied'), 'success') : toast(tr('toastCopyFail'), 'error'); }
export async function copyPart(txt) { (await copyText(txt)) ? toast(tr('toastAllCopied'), 'success') : toast(tr('toastCopyFail'), 'error'); }
export function saveArt() { actions.setCoverPrompt(get(genState).art); toast(tr('aiCoverSaved'), 'success'); }
/** ↺ reset: an empty form and no result (the open song is not touched) */
export function resetAll() {
  if (taken() || !confirm(tr('resetConfirmCreate'))) return;
  resetGen(); ideas.set([]); genErr.set(null);
  toast(tr('resetDone'), 'success');
}
export function clearOut() { setGen({ output: '', outMode: '', usage: null, fix: null, applied: true, prev: resultOf(get(genState)) }); }
