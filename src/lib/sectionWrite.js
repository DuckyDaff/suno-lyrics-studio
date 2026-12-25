/**
 * Run one AI operation on one editor section (api/generate.js mode 'section'): write it,
 * continue it, rewrite it … The new text streams into a draft shown in the section's card; the song
 * itself changes only when the text is complete (after auto-nikud), in one undo step. Stopping, an
 * error or opening another song therefore leaves the original words as they were.
 * 'write' also sends the neighbouring sections, so the new part continues the story
 * and fits the song's Style.
 */
import { get, writable } from 'svelte/store';
import { song, actions } from './song.js';
import { genState } from './genState.js';
import { settings } from './settings.js';
import { generate, orAbort } from './ai.js';
import { nikudLyrics } from './hebrew/nikud.js';
import { soften, asInSong } from './hebrew/say.js';
import { passBusy } from './sectionPass.js';
import { fillLeft, voiceOf } from './songs.js';
import { parseLyrics } from './lyricsParse.js';
import { t } from './i18n.js';
import { toast } from './toast.js';

/** the operation running now: { songId, secId, op, draft, step: 'write' | 'nikud' } | null */
export const sectionRun = writable(null);
let ctrl = null;
export function stopSection() { ctrl?.abort(); }

/* another song was opened: the run belongs to the one that was left */
song.subscribe(s => { const r = get(sectionRun); if (r && s.id !== r.songId) ctrl?.abort(); });

/** the nearest section with words before / after `id` */
function neighbours(sections, id) {
  const i = sections.findIndex(s => s.id === id);
  const has = s => (s.text || '').trim(), whole = sections.map(s => s.text).join('\n'), words = s => soften(s?.text || '', { whole });
  const prev = sections.slice(0, i).reverse().find(has);
  const next = sections.slice(i + 1).find(has);
  return {
    prev_name: sections[i - 1]?.name || '', prev_text: words(prev),
    next_name: sections[i + 1]?.name || '', next_text: words(next),
  };
}

const fail = code => Object.assign(new Error(code), { code });

/**
 * op: write | continue | rewrite | rhyme | shorter | longer | rap | backing | polish | translate.
 * hint: optional guidance from the writer. Throws (with .code) when nothing was written;
 * 'changed' = the section was edited or removed meanwhile.
 */
async function runSectionOp(sec, op, hint) {
  const cur = get(song), g = get(genState);
  const songId = cur.id, secId = sec.id, was = sec.text || '';
  const base = op === 'continue' ? was.replace(/\s+$/, '') : '';
  const whole = cur.sections.map(s => s.text).join('\n');
  const join = x => (base ? `${base}\n${x}` : x);
  const lang = /[א-ת]/.test(was || cur.sections.map(s => s.text).join('')) ? 'Hebrew' : 'English';
  const mine = new AbortController();
  const show = patch => sectionRun.update(r => (r && ctrl === mine ? { ...r, ...patch } : r));
  const put = text => { if (get(song).id !== songId || actions.putTexts([{ id: secId, was, text }]).skipped.length) throw fail('changed'); };
  ctrl = mine; sectionRun.set({ songId, secId, op, draft: base, step: 'write' });
  let got = '';
  try {
    const r = await generate(
      { mode: 'section', op, section: sec.name, section_text: soften(was, { whole }), language: lang,
        ...(hint.trim() ? { idea: hint.trim() } : {}),
        ...(op === 'write' ? neighbours(cur.sections, secId) : {}),
        ...(g.musicOn ? { music: { ...g.music, bars: [] }, bars: g.music.bars.find(r => r.name.toLowerCase() === sec.name.split(':')[0].trim().toLowerCase())?.bars } : {}) },
      (_, full) => { got = full; show({ draft: join(full) }); },
      { signal: mine.signal }
    );
    if (!r.text.trim()) throw fail('api_error');          // an empty answer must not empty the section
    let out = join(r.text);
    if (get(settings).autoNikud && /[א-ת]/.test(r.text) && op !== 'translate' && op !== 'backing') {
      show({ step: 'nikud', draft: out });
      // the words are ready: stopping now only gives up the nikud
      try { out = await orAbort(nikudLyrics(out, null, voiceOf(songId) ?? (cur.voice || ''), { whole }), mine.signal); }
      catch (e) { if (e.code === 'aborted' && get(song).id !== songId) throw e; }
    }
    out = asInSong(out, cur.said);
    put(out);
    return out;
  } catch (e) {
    e.left = get(song).id !== songId;
    // an empty section has nothing to lose: what was written until now is kept (e.kept), also in a song that was left
    if (!was.trim() && got.trim() && e.code !== 'changed') {
      if (e.left) e.kept = fillLeft(cur, secId, got.trim());
      else try { put(got.trim()); e.kept = true; } catch {}
    }
    throw e;
  } finally {
    if (ctrl === mine) { ctrl = null; sectionRun.set(null); }
  }
}

/** run an operation and tell the user how it ended; resolves to true when the section was written */
export async function runSection(sec, op, { hint = '' } = {}) {
  if (get(sectionRun) || get(passBusy)) return false;
  const tr = get(t);
  try {
    await runSectionOp(sec, op, hint);
    toast(tr('aiDone'), 'success');
    return true;
  } catch (e) {
    if (e.left) toast(tr(e.kept ? 'secLeftPart' : 'secLeft', { s: sec.name }), '', 5000);
    else if (e.code === 'aborted') toast(tr(e.kept ? 'secStoppedPart' : 'secStopped'), '', 4000);
    else if (e.code === 'changed') toast(tr('secChanged'), 'error', 5000);
    else {
      const k = e.code === 'stream_lost' ? 'secLost' : 'aiErr_' + e.code, msg = tr(k) !== k ? tr(k) : tr('aiErr_api_error');
      toast(`${msg}. ${tr(e.kept ? 'secStoppedPart' : 'secKept')}`, 'error', 5000);
    }
    return false;
  }
}

/**
 * "Arrange": fix a section's structure (line breaks on phrases, meter, rhyme scheme, grammar, a
 * clear hook) and split it when it is really two parts (a pre-chorus and a chorus). Every section
 * with the same text (the other choruses) gets the same result. One undo step.
 * Resolves to { parts, copies }: how many sections it became, and in how many places.
 * Throws code 'changed' when the section was edited, or another song opened, while Claude worked.
 */
export async function arrangeSection(sec, opts) {
  if (get(passBusy) || get(sectionRun)) throw fail('aborted');
  passBusy.set('arr');
  try { return await arrange(sec, opts); } finally { passBusy.set(''); }
}
async function arrange(sec, { signal } = {}) {
  const was = sec.text, { id: songId, voice } = get(song), secId = sec.id, name = sec.name;
  const whole = get(song).sections.map(s => s.text).join('\n');
  const lang = /[א-ת]/.test(was || '') ? 'Hebrew' : /[a-z]/i.test(was || '') ? 'English' : '';
  const r = await generate(
    { mode: 'section', op: 'arrange', section: name, section_text: soften(was, { whole }), ...(lang ? { language: lang } : {}) },
    null, { signal }
  );
  let out = r.text.trim();
  if (get(settings).autoNikud && /[א-ת]/.test(out)) { try { out = await nikudLyrics(out, null, voice || '', { whole }); } catch {} }
  out = asInSong(out, get(song).id === songId ? get(song).said : []);
  // split into parts when the answer carries tags; otherwise it is the section's new text
  const parts = /^\s*\[[^\]\n]+\]\s*$/m.test(out) ? parseLyrics(out) : [{ name, text: out }];
  if (!parts.length || !parts.some(p => (p.text || '').trim())) throw Object.assign(new Error('bad_arrange'), { code: 'api_error' });
  const cur = get(song);
  if (cur.id !== songId || cur.sections.find(s => s.id === secId)?.text !== was) throw fail('changed');
  const same = cur.sections.filter(s => s.text === was).map(s => s.id);
  actions.replaceSections(same, parts);
  return { parts: parts.length, copies: same.length };
}
