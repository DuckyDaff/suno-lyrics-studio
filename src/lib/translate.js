/**
 * Translating a Hebrew song into English. First the song is understood, in words the user can read and correct, then it
 * is written in English, line against line, and then the English is read once more and its weak lines are written again.
 * Its own screen (view 'translate'), in both designs: the result belongs to no open song until the user opens it as a
 * new one.
 */
import { derived, get, writable } from 'svelte/store';
import { onOtherTab, persisted } from './persist.js';
import { results } from './results.js';
import { song, actions, resetHistory } from './song.js';
import { songs, songList, newSong } from './songs.js';
import { artists, useArtist } from './artists.js';
import { settings } from './settings.js';
import { generate, busy } from './ai.js';
import { buildLyrics, isTagLine } from './suno.js';
import { parseLyrics } from './lyricsParse.js';
import { soften } from './hebrew/say.js';
import { stripNikud, HEBREW_RE } from './hebrew/nikud.js';
import { enterSong } from './stage.js';
import { view, mobileTab, homographs } from './ui.js';
import { copyText } from './clipboard.js';
import { toast } from './toast.js';
import { errMsg } from './aiError.js';
import { lang, t } from './i18n.js';

const tr = (key, vars) => get(t)(key, vars);

/* ── the form and the result ─────────────────────────────────── */
const { aside, bringBack, swap } = results(['output', 'outMode', 'whole', 'edits', 'src', 'about', 'aboutFor']);
export const trState = persisted('melodraft_translate', {
  source: 'library',      // library | paste
  songId: '', title: '', lyrics: '',
  at: '',                 // the song that was open when one was last chosen for the user (openTranslate)
  how: 'sing',            // sing | close
  notes: '',              // what the user wants the translator to know
  otherNotes: '',         // the same for what is chosen in the other tab of the form (library / paste)
  about: '',              // what the song is about, as Claude understood it (the user can correct it)
  aboutFor: null,         // what it was written for: { id of the song, words, notes, mine: corrected by the user }; null while it is being written
  src: null,              // the song as it was translated: { id, title, style, voice, artist, exclude, secs, how, notes, lyrics: the pasted words }
  output: '', outMode: '',
  whole: false,           // the translation was written to its end
  running: false,         // still true when the app opens: it was closed while a translation was being written
  edits: {},              // lines the user changed: { number: text }
  prev: null,             // the translation before this one (results.js)
  touched: 0,             // when it was changed last: of two tabs, the later one stays
});
const set = patch => trState.update(s => ({ ...s, ...patch, touched: Date.now() }));
export const setTr = set;

/** '' | 'about' | 'write' | 'check' — what is being done now */
export const trStep = writable('');
/** why the last translation was not written */
export const trErr = writable('');
let ctrl = null;
onOtherTab('melodraft_translate', v => {
  if (get(trStep) || (v.touched || 0) <= (get(trState).touched || 0)) return;
  closeLine(); trErr.set(''); trState.update(s => ({ ...s, ...v }));
});

/** names of sections, as lyric sites write them → the tags Suno knows */
const TAGS = [
  [/^(?:פרה.?פזמון|pre.?chorus)/i, 'Pre-Chorus'], [/^(?:פזמון|chorus|hook)/i, 'Chorus'], [/^(?:בית|verse)/i, 'Verse'],
  [/^סולו גיטרה/, 'Guitar Solo'], [/^סולו/, 'Solo'], [/^ראפ/, 'Rap'], [/^(?:נגינה|(?:קטע|מעבר) (?:מוזיקלי|אינסטרומנטלי))/, 'Instrumental'],
  [/^(?:גשר|מעבר|סי.?פארט|c.?part|bridge)/i, 'Bridge'], [/^(?:פתיחה|אינטרו|intro)/i, 'Intro'], [/^(?:סיום|סיומת|אאוטרו|outro)/i, 'Outro'],
];
const TIMES = /[x×]\s*(\d+)|(\d+)\s*(?:[x×]|פעמים)|פעמיים/i;
/** פזמון (פעמיים) → Chorus x2; what comes after a colon stays */
function tagOf(name) {
  const [, head, rest = ''] = /^([^:]*)(:.*)?$/.exec(name) || [, name], m = TAGS.find(([re]) => re.test(head.trim())), t = TIMES.exec(head);
  return m ? [m[1], head.replace(TIMES, '').match(/\d+/)?.[0], t && 'x' + (t[1] || t[2] || 2)].filter(Boolean).join(' ') + rest : name;
}
/** a line with tags of its own inside a section */
const tagLine = l => (HEBREW_RE.test(l) ? l.replace(/\[([^\]\n]+)\]/g, (_, x) => `[${tagOf(x.trim())}]`).replace(/\(?\s*פעמיים\s*\)?/, ' (x2)').trim() : l);

const HEAD = new RegExp('^(ה(?=פזמון))?(פרה.?פזמון|פזמון|בית|גשר|מעבר|סי.?פארט|c.?part|פתיחה|אינטרו|סיומת|סיום|אאוטרו|pre.?chorus|chorus|hook|verse|bridge|intro|outro)'
  + "(?:\\s+(\\d+)(?!\\s*[x×\\d])|\\s+([א-ת]['׳]?|ראשון|שני|שלישי|רביעי|אחרון|חוזר))?(?![א-תa-z'׳])"
  + '(\\s*\\(?\\s*(?:[x×]\\s*\\d+|\\d+\\s*[x×]|\\d+\\s+פעמים|פעמיים)\\s*\\)?)?(.*)$', 'i');
/**
 * "פזמון:" on a line of its own is a heading. A word alone is one only when it cannot be a line of the song (בית is also a home),
 * and brackets alone do not make one: they are backing vocals. gap: nothing stands right before the line.
 * → { tag, words: what the same line sings }, or null
 */
function heading(line, gap) {
  const l = line.replace(/^[\s*_~=#–—-]+|[\s*_~=#–—-]+$/g, ''), round = /^\(\s*([^()]*(?:\([^()]*\))?[^()]*?)\s*\)\s*(:?)$/.exec(l);
  const m = HEAD.exec(round ? round[1] + round[2] : l);
  if (!m) return null;
  const [, the, name, num, which, times = '', rest] = m, end = rest.trim(), colon = end[0] === ':', words = end.replace(/^[\s:.…–—-]+/, '');
  const chorus = /פזמון|chorus|hook/i.test(name), sure = chorus || !!num || (/[a-z]/i.test(name) && !HEBREW_RE.test(line));
  if (the && !colon) return null;
  if (words ? round || !(colon || /^[–—-]/.test(end)) || !sure : !(sure || colon || (which && gap))) return null;
  return { tag: tagOf(name + (num ? ' ' + num : '') + times), words };
}
/** pasted words → sections. Most sites have no tags, only such headings, and leave out what everybody sees: where the chorus ends, and what is in it the next time */
function pasted(text) {
  const lines = text.replace(/\r/g, '').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').split('\n'), empty = i => !lines[i]?.trim();
  const heads = lines.map((l, i) => heading(l, empty(i - 1))), isChorus = tag => /^chorus/i.test(tagOf(tag));
  const verses = heads.some(h => /^Verse/.test(h?.tag)) || lines.some(l => /^\s*\[\s*(?:בית|verse)/i.test(l));
  // a song that leaves an empty line under every heading
  const one = heads.findIndex(h => h && isChorus(h.tag)), airy = one >= 0 && !heads[one].words && empty(one + 1);
  let own = false, sung = false, gap = false, ref = false, chorus = 0;        // own: under such a heading; chorus: 1 inside the first one, 2 its words are known
  const out = [];
  lines.forEach((l, i) => {
    const h = heads[i], t = !h && /^\s*\[([^\]\n]+)\]\s*(.*)$/.exec(l), tag = h ? h.tag : t && isTagLine(l) ? tagOf(t[1].trim() + ' ' + t[2]).trim() : '';
    if (tag) {
      out.push(`[${h ? tag : t[2] ? tag : t[1].trim()}]`);
      own = !!h; gap = false; ref = own && chorus === 2 && isChorus(tag) && !h.words && !airy && empty(i + 1); sung = !!h?.words || ref;
      if (chorus < 2) chorus = isChorus(tag) ? (h?.words ? 2 : 1) : 0;
      if (h?.words) out.push(h.words);
      return;
    }
    if (empty(i)) gap = sung;
    else {
      // words after an empty line: the chorus is over, unless the site gives every verse its heading
      if (own && gap && (ref || !verses)) { out.push('[Verse]'); own = false; if (chorus === 1) chorus = 0; }
      if (chorus === 1) chorus = 2;
      sung = true; gap = false;
    }
    out.push(l);
  });
  const secs = parseLyrics(out.join('\n'));
  // "chorus" with nothing under it: the chorus again
  const again = secs.find(x => isChorus(x.name) && x.text)?.text;
  return secs.map(x => (again && !x.text && isChorus(x.name) ? { ...x, text: again } : x));
}
/** the song that was chosen: { id, title, style, voice, artist, exclude, sections } | null */
export const trSource = derived([trState, songList], ([c, list]) => {
  if (c.source === 'paste') return c.lyrics.trim() ? { id: '', title: c.title.trim(), style: '', voice: '', sections: pasted(c.lyrics) } : null;
  return list.find(x => x.id === c.songId) || null;
});

/* ── numbered lines ──────────────────────────────────────────── */
/** the words of a line alone, for "is it the same line": no nikud, no punctuation */
const bareOf = t => stripNikud(t).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** the same with its brackets: a chorus that comes back as backing vocals is not the same chorus */
const keyOf = t => stripNikud(t).replace(/[^\p{L}\p{N}()]+/gu, ' ').trim();
/**
 * Every sung line gets a number, so its translation always finds the way back to it. A section that repeats an earlier
 * one word for word (a chorus) shares its lines: [{ name, again, items: [{ n, t }] }], a tag or an empty line has no n.
 * said: the words of this song that are written the other way for Suno (say.js)
 */
export function numberLines(sections, said = []) {
  const whole = (sections || []).map(s => s.text || '').join('\n'), seen = new Map(), sung = l => l && !isTagLine(l);
  let n = 0;
  return (sections || []).map(s => {
    const text = soften(String(s.text || '').replace(/\r/g, '').trim(), { whole, said }), lines = text ? text.split('\n').map(l => l.trim()) : [];
    const key = lines.filter(sung).map(keyOf).join('\n'), old = key && seen.get(key);
    // a chorus that comes back may have tags of its own ([Final Chorus: big])
    if (old) { let i = 0; return { name: s.name, again: true, items: lines.map(t => (sung(t) ? { n: old[i++], t } : { t })) }; }
    const items = lines.map(t => (sung(t) ? { n: ++n, t } : { t }));
    seen.set(key, items.filter(x => x.n).map(x => x.n));
    return { name: s.name, again: false, items };
  });
}
export function numbered(secs) {
  return secs.map(s => {
    const own = s.items.find(x => x.t)?.n === undefined && s.items.length;
    const ns = s.items.filter(x => x.n).map(x => x.n);
    const tags = s.items.filter(x => !x.n && x.t).map(x => x.t + '\n').join('');
    const body = s.again && ns.length ? `${tags}(the same words as lines ${ns[0]}-${ns.at(-1)})` : s.items.map(x => (x.n ? `${x.n}| ${x.t}` : x.t)).join('\n');
    return (own ? '' : `[${s.name}]\n`) + body;
  }).join('\n\n').trim();
}
/** the answer → { title, style, lines: { n: text }, notes: { n: [texts] } }; also while it is still being written */
export function readAnswer(text) {
  const out = { title: '', style: '', lines: {}, notes: {} };
  let part = '';
  for (const raw of String(text || '').replace(/\r/g, '').split('\n')) {
    // also when it comes as **TITLE:** or ## LYRICS
    const h = raw.match(/^[\s#*]*(TITLE|STYLE|LYRICS|NOTES)[\s*]*:[\s*]*(.*)$/i) || raw.match(/^\s*[#*]+\s*(LYRICS|NOTES)[\s*]*()$/i);
    if (h) { part = h[1].toLowerCase(); if (part === 'title' || part === 'style') out[part] = h[2].replace(/[\s*]+$/, ''); continue; }
    const m = raw.match(part === 'notes' ? /^\s*[-•*]?\s*(\d{1,3})\s*\|\s*(.+)$/ : /^\s*(\d{1,3})\s*\|\s*(.+)$/);
    if (!m) continue;
    if (part === 'notes') (out.notes[+m[1]] ||= []).push(m[2].trim());
    else out.lines[+m[1]] = m[2].trim();
  }
  return out;
}

/** number → the numbers of the other lines with the same Hebrew words */
function twins(secs) {
  const words = new Map(secs.flatMap(s => s.items).filter(x => x.n).map(x => [x.n, bareOf(x.t)]));
  return n => [...words].filter(([m, w]) => m !== n && w === words.get(n)).map(([m]) => m);
}
/** the draft, with the lines that the second reading wrote again (and their notes, which take the place of the old ones) */
export function withCheck(draft, answer, secs = []) {
  const a = readAnswer(draft), c = readAnswer(answer), same = twins(secs);
  // a line that the Hebrew repeats, and that was the same in the draft, stays the same everywhere
  for (const n of Object.keys(c.lines).map(Number)) if (c.lines[n] !== a.lines[n]) for (const m of same(n)) if (a.lines[m] === a.lines[n] && (!c.lines[m] || m > n)) c.lines[m] = c.lines[n];
  const now = Object.keys(c.lines).filter(n => a.lines[n] && !HEBREW_RE.test(c.lines[n]) && c.lines[n] !== a.lines[n]);
  if (!now.length) return draft;
  const lines = { ...a.lines }, notes = { ...a.notes };
  for (const n of now) { lines[n] = c.lines[n]; if (c.notes[n]) notes[n] = c.notes[n]; else delete notes[n]; }
  return [`TITLE: ${a.title}`, `STYLE: ${a.style}`, 'LYRICS:', ...Object.entries(lines).map(([n, x]) => `${n}| ${x}`), 'NOTES:', ...Object.entries(notes).flatMap(([n, l]) => l.map(x => `- ${n} | ${x}`))].join('\n');
}

/** the translation next to the song: { title, style, secs: [{ name, again, items: [{ n, t, en, notes }] }], left: lines with no English } */
export const translation = derived(trState, c => {
  const a = readAnswer(c.output), nums = new Set();
  const secs = (c.src?.secs || []).map(s => ({ ...s, items: s.items.map(x => {
    if (!x.n) return x;
    const en = c.edits[x.n] ?? a.lines[x.n] ?? '';
    if (!en) nums.add(x.n);
    return { ...x, en, notes: a.notes[x.n] || [], mine: c.edits[x.n] != null };
  }) }));
  return { title: a.title, style: a.style, secs, left: nums.size, any: Object.keys(a.lines).length > 0 };
});

/** what a run that did not get to its end leaves. understood: what the song is about was written to its end */
function settle(understood) {
  // the line it was writing when it stopped is not a line
  const { whole, output: o } = get(trState);
  if (!whole && o) set({ output: o.slice(0, o.lastIndexOf('\n') + 1) });
  // no English at all: the translation before this one comes back, or at least what was understood stays
  if (!get(translation).any) { set({ output: '' }); set(bringBack(get(trState)) || { outMode: '', ...(understood ? {} : { about: '', aboutFor: null, src: null }) }); }
}
// the app was closed in the middle of it
if (get(trState).running) {
  const cut = !get(trState).whole;
  settle(!!get(trState).aboutFor); set({ running: false });
  if (cut && get(translation).any && !get(trState).whole) trErr.set(tr('trLost'));
}

/* ── running ─────────────────────────────────────────────────── */
/** what every request about this song says. The song that is open now has no part in it */
const asked = (src, words) => ({
  numbered: words, srcTitle: src.title || '', srcStyle: src.style || '', voice: src.voice || '', how: src.how, notes: src.notes,
  uiLang: get(lang), lyrics: '', title: '', style: '', artist: null, producerTag: '',
});

/** almost the same lines, or the same ones and more? Pasted words have no id to know them by */
function near(a = '', b = '') {
  if (a === b) return !!a.trim();
  const [A, B] = [a, b].map(x => new Set(x.split('\n').map(bareOf).filter(Boolean))), n = [...B].filter(l => A.has(l)).length;
  return n > 0 && n >= Math.min(A.size, B.size) * .6;
}

export function stop() { ctrl?.abort(); }
export async function run() {
  if (get(trStep)) return stop();
  if (get(busy)) return toast(tr('genBusyElse'), 'error');
  const s = get(trSource), c = get(trState);
  const secs = s ? numberLines(s.sections, s.said) : [], words = numbered(secs);
  if (!secs.some(x => x.items.some(i => i.n))) return toast(tr('trNoSource'), 'error');
  if (!HEBREW_RE.test(words)) return toast(tr('trNoHe'), 'error');
  trErr.set(''); closeLine();
  const src = { id: s.id || '', title: s.title || '', style: s.style || '', voice: s.voice || '', artist: s.artist || null, exclude: s.exclude || '', secs, how: c.how, notes: c.notes.trim(), ...(s.id ? {} : { lyrics: c.lyrics }) };
  // what was understood stays good for the same words, unless there is something new to know. What the user corrected
  // stays for this song, also after some of its words were changed
  const bare = secs.filter(x => !x.again).flatMap(x => x.items).filter(x => x.n).map(x => bareOf(x.t)).join('\n'), about = { id: src.id, words: bare, notes: src.notes, mine: false };
  // (another song may have been translated in between: then it waits in the translation before)
  const ofIt = f => !!f && f.id === src.id && (!!src.id || near(f.words, bare)), fits = f => ofIt(f) && (f.mine || (f.words === bare && f.notes === src.notes));
  const from = (ofIt(c.aboutFor) ? [c] : [c.prev, c.prev?.older]).find(x => x?.about?.trim() && fits(x.aboutFor)), keep = !!from;
  // a translation that was cut off does not push away the whole one before it, unless the user wrote in it
  const cut = c.output && !c.whole && c.prev && !Object.keys(c.edits).length;
  set({ ...(cut ? { prev: { ...c.prev, older: null } } : aside(c)), output: '', outMode: 'tr', whole: false, running: true, edits: {}, src, about: keep ? from.about : '', aboutFor: keep ? { ...about, mine: from.aboutFor.mine } : null });
  ctrl = new AbortController();
  let understood = keep;
  try {
    if (!keep) {
      trStep.set('about');
      const r = await generate({ mode: 'trAbout', ...asked(src, words) }, (_, full) => set({ about: full }), { signal: ctrl.signal });
      set({ about: r.text, aboutFor: about }); understood = !!r.text.trim();
    }
    trStep.set('write');
    const r = await generate({ mode: 'translate', ...asked(src, words), about: get(trState).about }, (_, full) => set({ output: full }), { signal: ctrl.signal });
    set({ output: r.text });
    if (!get(translation).any) throw Object.assign(new Error('empty'), { code: 'api_error' });
    set({ whole: true });
    await secondReading(src, words, r.text);
    if (get(view) !== 'translate') toast(tr('trReady', { t: src.title || tr('untitled') }), 'success', 5000);
  } catch (e) {
    if (e.code !== 'aborted') {
      const msg = e.code === 'stream_lost' && get(translation).any ? tr('trLost') : errMsg(e.code);
      trErr.set(msg + (e.detail ? ' — ' + e.detail : ''));
      if (get(view) !== 'translate') toast(msg, 'error', 6000);
    }
  } finally {
    settle(understood);
    // the next visit to the screen shows this, also when another song was opened meanwhile
    set({ running: false, at: get(song).id });
    ctrl = null; trStep.set('');
  }
}
/** the draft is whole already, so whatever happens here (stopped, no answer) it stays */
async function secondReading(src, words, draft) {
  trStep.set('check');
  const english = Object.entries(readAnswer(draft).lines).map(([n, x]) => `${n}| ${x}`).join('\n');
  try {
    const r = await generate({ mode: 'trCheck', ...asked(src, words), about: get(trState).about, english }, (_, full) => set({ output: withCheck(draft, full.slice(0, full.lastIndexOf('\n') + 1), src.secs) }), { signal: ctrl.signal });
    set({ output: withCheck(draft, r.text, src.secs) });
  } catch (e) { if (e.code !== 'aborted') toast(tr('trNoCheck'), '', 7000); }
}
/** the user corrects what was understood: it is kept for the next translation of these words */
export function setAbout(text) { const f = get(trState).aboutFor; set({ about: text, aboutFor: f && { ...f, mine: !!text.trim() } }); }
/** ↩ the translation before this one (again: forward) */
export function swapPrev() { const c = get(trState); if (c.prev && !get(trStep)) { closeLine(); trErr.set(''); set(swap(c)); toSrc(); } }

/* ── the form, and the song on screen ────────────────────────── */
const other = c => {
  if (!c.src) return false;
  const paste = c.source === 'paste';
  return paste === !!c.src.id || (paste ? !near(c.lyrics, c.src.lyrics) : c.songId !== c.src.id);
};
/** is the song that is chosen now another one than the one that was translated */
export const otherSong = derived(trState, other);
/** does the form ask for something else than what is on screen */
export const changed = derived(trState, c => other(c) || (!!c.src && (c.how !== c.src.how || c.notes.trim() !== c.src.notes)));
/** each tab of the form has notes of its own: they are about one song, and do not go on to the next one */
const tab = (c, source) => (c.source === source ? {} : { source, notes: c.otherNotes, otherNotes: c.notes });
/** the form says again what the translation on screen was made of */
export function toSrc() {
  const c = get(trState), { src } = c;
  if (!src) return;
  // pasted words that were only corrected stay corrected
  const words = src.id ? { songId: src.id } : near(c.lyrics, src.lyrics) ? {} : { lyrics: src.lyrics || '', title: src.title };
  set({ ...tab(c, src.id ? 'library' : 'paste'), ...words, how: src.how, notes: src.notes });
}
export function chooseTab(source) { trErr.set(''); set(tab(get(trState), source)); }
/** the pasted words; when they become another song, the notes of the one before go */
export function setWords(lyrics) {
  const c = get(trState), was = other(c), is = other({ ...c, lyrics }), notes = c.notes.trim();
  if (is) trErr.set('');
  set({ lyrics, ...(!was && is && notes === c.src.notes ? { notes: '' } : was && !is && !notes ? { notes: c.src.notes } : {}) });
}
export function chooseSong(id) {
  const c = get(trState), src = c.src?.id && c.src.id === id ? c.src : null, same = c.songId === id;
  if (!same) trErr.set('');
  set({ ...tab(c, 'library'), songId: id, at: get(song).id, ...(same ? {} : src ? { how: src.how, notes: src.notes } : { notes: '' }) });
}
/** the translation screen, in either design; with a song chosen */
export function openTranslate(id) {
  const c = get(trState), open = get(song).id;
  if (get(trStep)) { if (id && id !== c.src?.id) toast(tr('trBusyWith', { t: c.src?.title || tr('untitled') }), '', 6000); }
  else if (id) chooseSong(id);
  // another Hebrew song was opened since: it is probably the one to translate
  else if (open !== c.at && get(songList).some(x => x.id === open && x.sections?.some(s => HEBREW_RE.test(s.text || '')))) chooseSong(open);
  view.set('translate');
}

/* ── one line ────────────────────────────────────────────────── */
/** the line that is open: { n, busy, list: [{ en, why }], err } | null */
export const line = writable(null);
let lineCtrl = null;
export function closeLine() { lineCtrl?.abort(); lineCtrl = null; line.set(null); }
export function openLine(n) { const same = get(line)?.n === n; closeLine(); if (!same) line.set({ n, busy: false, list: [], err: '' }); }
export function setLine(n, text) {
  trState.update(s => {
    const edits = { ...s.edits }, v = String(text ?? '').replace(/\s+/g, ' ').trim();
    if (!v || v === readAnswer(s.output).lines[n]) delete edits[n]; else edits[n] = v;
    return { ...s, edits, touched: Date.now() };
  });
}
/** 4 other ways to say the open line. ask: what the user wants different */
export async function moreWays(ask = '') {
  const l = get(line), c = get(trState);
  if (!l || l.busy || !c.src) return;
  if (get(busy)) return toast(tr('genBusyElse'), 'error');
  const mine = lineCtrl = new AbortController(), put = patch => line.update(x => (x && lineCtrl === mine ? { ...x, ...patch } : x));
  put({ busy: true, list: [], err: '' });
  const words = numbered(c.src.secs), done = new Set();
  const english = get(translation).secs.flatMap(s => s.items).filter(x => x.n && x.en && !done.has(x.n) && done.add(x.n)).map(x => `${x.n}| ${x.en}`).join('\n');
  const read = text => text.split('\n').map(x => x.replace(/^\s*(?:[-•*]|\d+[.)|])\s*/, '').split(/\s+\|\s+/)).filter(x => x.length > 1 && x[0].trim()).map(([en, ...why]) => ({ en: en.trim(), why: why.join(' ').trim() })).slice(0, 4);
  try {
    const r = await generate({ mode: 'trLine', ...asked(c.src, words), about: c.about, english, line: l.n, ask }, (_, full) => put({ list: read(full) }), { signal: mine.signal });
    const list = read(r.text);
    put({ busy: false, list, err: list.length ? '' : errMsg('api_error') });
  } catch (e) { put({ busy: false, err: e.code === 'aborted' ? '' : errMsg(e.code) }); }
}

/* ── using it ────────────────────────────────────────────────── */
/** a line with no English yet stays in Hebrew, so nothing of the song disappears */
const english = v => v.secs.map(s => ({ name: HEBREW_RE.test(s.name) ? tagOf(s.name.trim()) : s.name, text: s.items.map(x => (x.n ? x.en || x.t : tagLine(x.t))).join('\n').trim() }));
export async function copyEnglish() {
  (await copyText(buildLyrics({ sections: english(get(translation)) }))) ? toast(tr('trCopied'), 'success') : toast(tr('toastCopyFail'), 'error');
}
/** the English becomes a new song. The Hebrew one is not touched */
export function openAsSong() {
  const v = get(translation), { src } = get(trState);
  if (!v.any || get(trStep)) return;
  const secs = english(v), artist = src.artist && get(artists).find(a => a.id === src.artist.id && !a.deleted);
  const from = src.id && get(songs).find(x => x.id === src.id && !x.deleted);
  closeLine(); newSong();
  useArtist(artist?.id);
  if (src.voice) actions.setVoice(src.voice);
  if (src.exclude) actions.setExclude(src.exclude);
  actions.replaceAll(secs, v.style || src.style || null, { title: v.title || src.title, ...(src.artist ? { artist: src.artist } : {}) });
  song.update(s => ({ ...s, sections: s.sections.map(x => ({ ...x, dir: 'ltr' })), ...(src.title || from ? { coverOf: { ...(from ? { id: from.id } : {}), title: src.title, tr: true } } : {}) }));
  resetHistory();                                          // undo does not go back to before it was a translation
  homographs.set(new Map()); mobileTab.set('editor'); enterSong();
  toast(tr('trOpened'), 'success', 4000);
}
