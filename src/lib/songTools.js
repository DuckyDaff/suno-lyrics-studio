/**
 * What can be done to the words of the open song as a whole: prepare for Suno, fresh words, nikud and
 * the like, who sings to whom. Used by the editor and the top bar, and by the words stage of the new design.
 */
import { derived, get, writable } from 'svelte/store';
import { song, actions } from './song.js';
import { settings } from './settings.js';
import { buildLyrics } from './suno.js';
import { takeSnap, applyPass, passBusy, passes, undone, addPass, takeBack, canPutAgain, putAgain } from './sectionPass.js';
import { runSunoFix, breathless } from './sunoFix.js';
import { nikudLyrics, nikudWithHomographs, nakdan, unvocalizedWords, HEBREW_RE } from './hebrew/nikud.js';
import { latinize, phonetic } from './hebrew/translit.js';
import { genState } from './genState.js';
import { busy } from './ai.js';
import { sectionRun } from './sectionWrite.js';
import { runSynonyms, markRanges, synMarks, SYN_LEVELS } from './synonyms.js';
import { applyVoice } from './voice.js';
import { homographs } from './ui.js';
import { t } from './i18n.js';
import { toast } from './toast.js';
import { failMsg } from './aiError.js';

const tr = (key, vars) => get(t)(key, vars);

export const lyrics = derived(song, s => buildLyrics(s));
export const hasText = derived(song, s => s.sections.some(x => (x.text || '').trim()));
/** something writes into the sections now: a pass, a section being written, the voice, nikud for all of it */
export const lock = derived([passBusy, sectionRun], ([p, r]) => !!p || !!r);
/** … or Claude is busy with anything else */
export const locked = derived([busy, lock], ([b, l]) => b || l);
/** what is still wrong with how the words are written: lines without a breath, Hebrew words without nikud */
export const todo = derived(lyrics, l => ({ long: l ? breathless(l) : 0, bare: l ? unvocalizedWords(l.replace(/^\s*\[[^\]\n]*\]\s*$/gm, '')).length : 0 }));

/* ── passes: written section by section; what was edited while one ran, or after it, stays as the user left it ── */
const lastOf = (list, kind, id) => list.filter(p => p.kind === kind && p.songId === id).pop() || null;
/** the "prepare for Suno" pass that can be taken back */
export const fix = derived([passes, song], ([l, s]) => lastOf(l, 'fix', s.id));
const synOn = derived([passes, song], ([l, s]) => lastOf(l, 'syn', s.id));
const again = derived([undone, song], ([u, s]) => (canPutAgain(u, s) ? u : null));
/** the last fresh-words pass: on = its words are in the text now, marked = they are highlighted */
export const syn = derived([synOn, again, synMarks], ([on, ag, m]) => (ag || on ? { ...(ag || on), on: !ag, marked: Object.keys(m).length > 0 } : null));

const keptToast = names => { if (names.length) toast(tr('keptEdited', { s: names.join(', ') }), '', 6000); };
const otherToast = names => { if (names.length) toast(tr('passOther', { s: names.join(', ') }), '', 6000); };
const shortToast = names => { if (names.length) toast(tr('passShort', { s: names.join(', ') }), '', 7000); };
function backToast({ names, whole }) { if (whole) toast(tr('passWhole'), '', 6000); otherToast(names); }
function passError(e, failKey) {
  if (e.code === 'aborted') return;
  if (e.code === 'gone') toast(tr('passGone'), '', 5000);
  else toast(e.code === 'changed' ? tr('passChanged') : failMsg(failKey, e), 'error', 6000);
}

/** the song holds the user's own words: change only how they are written */
export async function prepare() {
  if (get(locked) || !get(hasText)) return;
  const snap = takeSnap(), he = HEBREW_RE.test(snap.lyrics), voice = get(song).voice || '', nikud = get(settings).autoNikud;
  passBusy.set('fix');
  try {
    const r = await runSunoFix(snap.lyrics, { keepWords: true, style: get(song).style, form: get(genState).form, language: he ? 'Hebrew' : '' });
    let text = r.lyrics;
    if (nikud && HEBREW_RE.test(text)) { try { text = await nikudLyrics(text, null, voice); } catch {} }
    const { rec, kept, short } = applyPass(snap, text);
    addPass({ kind: 'fix', songId: snap.songId, rec, changes: r.changes, at: Date.now() });
    toast(tr('fxDone'), 'success');
    keptToast(kept); shortToast(short);
  } catch (e) { passError(e, 'fxFail'); }
  finally { passBusy.set(''); }
}
export function unprepare() {
  if (!get(fix)) return;
  backToast(takeBack('fix')); synMarks.set({});
}

/* fresh words: Claude swaps words for synonyms; the new words are highlighted until the section is edited */
/** how far the pass goes (words / + spelling / + phrasing / skeleton), remembered on this device */
export const synLevel = writable((() => { try { const v = localStorage.getItem('melodraft_syn_level'); return SYN_LEVELS.includes(v) ? v : 'words'; } catch { return 'words'; } })());
export function setSynLevel(v) { synLevel.set(v); try { localStorage.setItem('melodraft_syn_level', v); } catch {} }
/** highlight every word the pass changed, in the sections that still hold its text */
function mark(rec) {
  const pairs = rec.items ? rec.items.map(it => [it.id, it.was, it.text]) : rec.after.map((x, i) => [x.id, rec.before[i]?.text || '', x.text || '']);
  const out = {};
  for (const [id, was, text] of pairs) {
    if ((get(song).sections.find(x => x.id === id)?.text || '') !== text) continue;
    const ranges = markRanges(was, text);
    if (ranges.length) out[id] = { text, ranges };
  }
  synMarks.set(out);
}
export async function freshWords() {
  if (get(locked) || !get(hasText)) return;
  const snap = takeSnap(), he = HEBREW_RE.test(snap.lyrics), voice = get(song).voice || '';
  passBusy.set('syn');
  try {
    const r = await runSynonyms(snap.lyrics, { language: he ? 'Hebrew' : '', level: get(synLevel), vocalize: get(settings).autoNikud && he ? x => nikudLyrics(x, null, voice) : null });
    const { rec, kept, short } = applyPass(snap, r.lyrics);
    mark(rec);
    addPass({ kind: 'syn', songId: snap.songId, rec, changes: r.changes, at: Date.now() });
    const made = r.changes.filter(c => !c.kept).length;
    toast(made ? tr('synDone', { n: made }) : tr('synNone'), 'success');
    keptToast(kept); shortToast(short);
  } catch (e) { passError(e, 'synFail'); }
  finally { passBusy.set(''); }
}
export function synUndo() {
  if (!get(synOn)) return;
  backToast(takeBack('syn')); synMarks.set({});
}
export function synRedo() {
  if (!get(again)) return;
  const { names, pass } = putAgain();
  otherToast(names); mark(pass.rec);
}
export const hideMarks = () => synMarks.set({});

/* ── nikud, Latin letters or phonetic spelling for the whole song ── */
export async function applyAll(kind) {
  if (get(lock)) return;
  const secs = get(song).sections.filter(s => (s.text || '').trim());
  if (!secs.length) return toast(tr('toastEmpty'), 'error');
  passBusy.set('all');
  const songId = get(song).id, items = secs.map(s => ({ id: s.id, name: s.name, was: s.text })), amb = new Map();
  try {
    for (const it of items) {
      if (kind === 'nikud') { const r = await nikudWithHomographs(it.was); it.text = r.text; amb.set(it.id, r.ambiguous); }
      else if (kind === 'latin') { let src = it.was; try { src = await nakdan(it.was); } catch {} it.text = latinize(src); }
      else it.text = phonetic(it.was);
    }
    if (get(song).id !== songId) return toast(tr('passGone'), '', 5000);
    // one undo step; a section edited while this ran stays as the user left it
    const { skipped } = actions.putTexts(items);
    homographs.update(m => { const nm = new Map(m); for (const [id, l] of amb) if (!skipped.includes(id)) l.length ? nm.set(id, l) : nm.delete(id); return nm; });
    toast(tr('toastAllDone', { n: items.length - skipped.length }), 'success');
    const kept = items.filter(it => skipped.includes(it.id)).map(it => it.name);
    if (kept.length) toast(tr('keptEdited', { s: kept.join(', ') }), '', 6000);
  } catch { toast(tr('toastNikudFail'), 'error'); }
  finally { passBusy.set(''); }
}

/* ── who sings to whom: a property of the song ── */
export const VOICE_OPTS = [['m>f', 'vpMF'], ['m>m', 'vpMM'], ['f>m', 'vpFM'], ['f>f', 'vpFF']];
export async function pickVoice(v) {
  const n = await applyVoice(v);
  if (n > 0) toast(tr('vpFixed', { n }), 'success');
  else if (n < 0) toast(tr('toastNikudFail'), 'error');
}
