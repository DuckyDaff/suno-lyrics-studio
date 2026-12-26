/**
 * Words that Suno sings wrong, and how the user had them written: "sipur" that came out as "sifur" is written סִי-פּוּר.
 * A word that was fixed by itself is remembered, and written that way in the next songs too.
 */
import { get } from 'svelte/store';
import { onOtherTab, persisted } from '../persist.js';
import { settings } from '../settings.js';
import { forSuno, onLines, splitPrefix, units, join, thinWords, isRisky, hardened, HE_JOINED, HE_WORD } from './sunoSpell.js';

/** words: { the word as forSuno() writes it: 1 (always write it the other way) | 0 (only where it was asked for) } */
export const say = persisted('melodraft_say', { words: {} });
let words = {}, back = {};               // back: the other way of writing → the word
// a word is kept without the letters before it, so none are looked for in it (להכיר is kept as הַכִּיר)
say.subscribe(s => { words = s.words || {}; back = Object.fromEntries(Object.keys(words).map(w => [hardened(w, 0).normalize('NFC'), w])); });
// in a fixed order, so that two tabs that learn at the same moment end with the same text and stop telling each other
onOtherTab('melodraft_say', v => say.update(s => ({ ...s, words: Object.fromEntries(Object.entries({ ...s.words, ...v.words }).sort(([a], [b]) => (a < b ? -1 : 1))) })));
/** the word as it is kept: without the letters before it */
export const keyOf = w => { const x = forSuno(w); return splitPrefix(x)[1] || x; };

/** is nikud written for Suno (and not by the textbook) */
export const forSunoOn = () => get(settings).sunoNikud !== false;

/** the word with its core changed by fn(core), or null when fn has nothing to say about it */
function core(word, fn) {
  const whole = fn(word);
  if (whole) return whole;
  const [pre, w] = splitPrefix(word), r = pre && fn(w);
  return r ? pre + r : null;
}
/**
 * The words that the site wrote the other way since it was opened, as they look. A song keeps the keys of its own ones
 * (song.said), because the look alone does not say it: in a text with textbook nikud the wall is הַקִּיר too (see context)
 */
const ours = new Set();
const other = w => { if (w !== null) ours.add(w.normalize('NFC')); return w; };
const turned = w => other(hardened(w));
/** a word that is remembered → the way to write it; anything else as it is */
const known = w => other(core(w, x => words[x] === 1 && hardened(x, 0))) || w;

/**
 * קּ is a כּ that was written the other way only where a ק never has a dagesh: in words that were written for Suno.
 * The textbook writes one in the wall (הַקִּיר) too, so in a text with textbook nikud (a dagesh in other letters) only the
 * words that the song says were changed in it are taken for that. A hyphen is always clear.
 * whole: the text that shows which of the two it is; said: the keys of the words that were changed in this song
 */
const TEXTBOOK = /[אגדהזחטילמםנןסעצץרשת][\u05b0-\u05bb\u05c1\u05c2\u05c7]*\u05bc/;
const none = [];
let mine = none;
/** is this text vocalized the way it was before the site wrote nikud for Suno? One dagesh that the user added by hand does not make it so */
export const isTextbook = text => String(text).split(/\s+/).filter(w => TEXTBOOK.test(w)).length > 2;
/** the open song tells which words were changed in it (songTools.js) */
export const ownWords = said => { mine = said || none; };
const context = ({ whole = '', said = mine } = {}) => ({ book: !forSunoOn() || TEXTBOOK.test(whole), said });
/** a word written the other way → the word itself (הַסִי-פּוּר → הַסִיפּוּר), or null. Any letters may stand before it: the changed word does not show where it begins */
function original(word, { book, said }) {
  if (!/-|ק[\u05b0-\u05bb\u05c7]*\u05bc/.test(word)) return null;
  const u = units(word);
  for (let i = 0; i < 6 && i < u.length - 1; i++) {
    if (i && !'ושהכלמב'.includes(u[i - 1][0])) return null;
    const how = join(u.slice(i)).normalize('NFC'), k = back[how];
    if (k) return how.includes('-') || !book || said.includes(k) ? join(u.slice(0, i)) + k : null;
  }
  return null;
}
/** fn(part, the word itself or null) on every word; one that is written with a hyphen comes whole, also next to another (סַ-בָּא-סַ-בָּא) */
const eachWord = (text, fn, ctx) => String(text).replace(HE_JOINED, all => {
  const p = all.split('-'), out = [];
  for (let i = 0; i < p.length;) {
    let j = p.length, was = null;
    while (j > i && !(was = original(p.slice(i, j).join('-'), ctx))) j--;
    if (!was) j = i + 1;
    out.push(fn(p.slice(i, j).join('-'), was)); i = j;
  }
  return out.join('-');
});
/**
 * The forms the user picked for a word (wordForms.js), for every song by itself: { songId: { form: [the words it was, newest first] } }.
 * They are the user's own way of writing: nikud leaves them, and the original is the way back. On this device only
 */
export const forms = persisted('melodraft_forms', { songs: {} });
let all = {}, songId = '', of = {};
const look = () => { of = (songId && all[songId]) || {}; };
forms.subscribe(s => { all = s.songs || {}; look(); });
/** the open song (songTools.js) */
export const ownForms = id => { songId = id || ''; look(); };
const listOf = (map, k) => (map && Object.hasOwn(map, k) ? map[k] : []);
onOtherTab('melodraft_forms', v => forms.update(s => {
  const songs = {};
  for (const id of [...new Set([...Object.keys(s.songs), ...Object.keys(v.songs || {})])].sort()) {
    const x = s.songs[id], y = v.songs?.[id];
    songs[id] = Object.fromEntries([...new Set([...Object.keys(x || {}), ...Object.keys(y || {})])].sort().map(k => [k, [...new Set([...listOf(x, k), ...listOf(y, k)])].sort()]));
  }
  // the order of a list is kept when both tabs have the same words in it
  for (const id in songs) for (const k in songs[id]) for (const m of [v.songs?.[id], s.songs[id]]) if (listOf(m, k).length === songs[id][k].length) songs[id][k] = listOf(m, k);
  return { ...s, songs };
}));
/** the words that were written this way in the open song, the newest first */
export const pickedAll = w => listOf(of, w.normalize('NFC'));
export const picked = w => pickedAll(w)[0];
/** words: what it was. A form without nikud is not kept: it looks like any word that has none yet */
export function pick(form, words) {
  const k = form.normalize('NFC');
  if (!songId || (/[א-ת]/.test(k) && !/[\u05b0-\u05c7]/.test(k))) return;
  const list = [...new Set([...words.map(w => w.normalize('NFC')), ...pickedAll(k)])].filter(w => w && w !== k).slice(0, 4);
  if (!list.length || list.join() === pickedAll(k).join()) return;
  const id = songId;
  forms.update(s => ({ ...s, songs: Object.fromEntries([...Object.entries(s.songs).filter(([x]) => x !== id).slice(-99), [id, { ...s.songs[id], [k]: list }]]) }));
}
/** a word with what stands around it (a comma, a quote) → is it a form that was picked */
const EDGE = /^[^א-תa-zA-Z]+|[^א-ת\u05b0-\u05c7a-zA-Z]+$/g;
export const isPicked = token => picked(token.replace(EDGE, '')) !== undefined;
/** fn(old word, new word) on every word of a line, when the two still have the same words */
export function byWord(was, now, fn) {
  const a = was.split(/(\s+|־)/), b = now.split(/(\s+|־)/);
  return a.length !== b.length ? null : b.map((w, i) => fn(a[i], w)).join('');
}
/** now, with every picked form of was in its place */
export const keepPicked = (was, now) => byWord(was, now, (a, b) => (isPicked(a) ? a : b)) ?? now;
/** a word that Dicta gave, as it is written in the song */
export const spelled = text => (forSunoOn() ? forSuno(text) : text);
/** and also the way the user had it written before */
export const write = text => (forSunoOn() ? String(text).replace(HE_WORD, w => known(forSuno(w))) : text);
/** the same for words that are in a song already; the ones that are written the other way stay. o: as in soften() */
export const rewriteAll = (text, o) => { const ctx = context({ whole: text, ...o }); return onLines(text, l => l.replace(HE_JOINED, all => (isPicked(all) ? all : eachWord(all, (w, was) => (was ? w : known(forSuno(w))), ctx)))); };
/** the words themselves, without the other way of writing. o: { whole, said } (see context), when the text is not all of it, or not of the open song */
export const soften = (text, o) => eachWord(text, (w, was) => was || w, context({ whole: text, ...o }));
/** the words that were changed in this song are written that way again, in words that came back from Claude without it */
export const asInSong = (text, said = mine) => (said.length ? onLines(text, l => eachWord(l, (w, was) => (!was && isRisky(w) && said.includes(keyOf(w)) ? turned(w) : w), context({ whole: text, said }))) : text);
/** write it the other way again, for a word that was softened only to look at it */
export const harden = text => String(text).replace(HE_WORD, w => (isRisky(w) ? turned(w) : w));

/**
 * The words of a song that Suno may miss, and the ones that are written the other way already, each once:
 * { risky: [[word, how]], done: [[how, word]], kept: the risky ones that will be written so in the next songs (a change that was undone),
 *   thin: [[word, with the ו that nikud took away]] }
 */
export function sayList(text, said, whole = text) {
  const risky = new Map(), done = new Map(), ctx = context({ whole, ...(said ? { said } : {}) });
  const rest = onLines(text, l => eachWord(l, (w, was) => { const x = forSuno(w); if (was) done.set(w, was); else if (isRisky(x)) risky.set(w, hardened(x)); return was ? '' : w; }, ctx));
  return { risky: [...risky], done: [...done], kept: [...risky].filter(([w]) => words[keyOf(w)] === 1), thin: thinWords(rest.replace(HE_JOINED, w => (isPicked(w) ? '' : w))) };
}
/** the keys of the words that are written the other way in these words */
export const saidIn = (text, whole) => [...new Set(sayList(text, null, whole).done.map(([, w]) => keyOf(w)))];
/** the keys of the words that the site wrote the other way in the new text, and that were not there before */
export function newSaid(was, now) {
  if (!ours.size || was === now) return [];
  const keys = new Set(), look = (text, fn) => onLines(text, l => eachWord(l, (w, of) => { if (of) fn(w, of); return w; }, { book: false, said: none })), had = new Set();
  look(was, w => had.add(w)); look(now, (w, of) => { if (!had.has(w) && ours.has(w.normalize('NFC'))) keys.add(keyOf(of)); });
  return [...keys];
}

/** remember how these words are written; always: also in the next songs */
export function learn(list, always) {
  learnKeys(list.map(keyOf), always);
}
/** the same for words as they are kept (a song that came from another device brings its own) */
export function learnKeys(keys, always) {
  const add = {};
  for (const k of keys) { const v = always || words[k] === 1 ? 1 : 0; if (words[k] !== v && hardened(k, 0) !== k) add[k] = v; }
  if (Object.keys(add).length) say.update(s => ({ ...s, words: { ...s.words, ...add } }));
}
/** the other form of a word (מְחַכֶּה → מְחַכָּה) is written the way the word is */
export const learnLike = (w, was) => learn(w.match(HE_WORD) || [], (was.match(HE_WORD) || []).some(x => words[keyOf(x)] === 1));
/** is it written the other way in every song */
export const always = w => words[keyOf(w)] === 1;
/** keep the way back, but do not write it like that by itself any more */
export const forget = w => say.update(s => ({ ...s, words: { ...s.words, [keyOf(w)]: 0 } }));
/**
 * write these words (and the same words with other letters before them) the other way, or back, wherever they are in the text.
 * A real ק with a textbook dagesh loses it then (it is not heard): from now on such a ק in the song is one of ours
 */
export function rewrite(text, list, back = false, whole = text) {
  const keys = new Set([list].flat().map(keyOf)), ctx = context({ whole });
  return onLines(text, l => eachWord(l, (x, was) => {
    if (was) return back && keys.has(keyOf(was)) ? was : x;
    const y = forSuno(x);
    return back ? x : keys.has(keyOf(y)) && isRisky(y) ? turned(y) : /ק[\u05b0-\u05bb\u05c7]*\u05bc/.test(x) ? y : x;
  }, ctx));
}

/* ── the two forms of a word (רוֹצֶה / רוֹצָה) in a text, in either way of writing ── */
const swapWord = (text, from, to) => onLines(text, l => l.replace(HE_JOINED, all => (all === from ? to : all.split('-').map(x => (x === from ? to : x)).join('-'))));
/** { masc, fem } as nikud.js gives them → the text with every one of them in this gender */
export const putGender = (text, pair, gender) => {
  const to = pair[gender], from = pair[gender === 'masc' ? 'fem' : 'masc'], plain = swapWord(text, from, to), out = swapWord(plain, harden(from), harden(to));
  if (out !== plain) learnLike(to, from);                  // the other form is written that way too, and has a way back
  return out;
};
/** the form that is in the text: { current: as it is written there, gender }, or null */
export function genderIn(text, pair) {
  for (const gender of ['masc', 'fem']) for (const current of [pair[gender], harden(pair[gender])]) if (swapWord(text, current, '') !== text) return { current, gender };
  return null;
}
