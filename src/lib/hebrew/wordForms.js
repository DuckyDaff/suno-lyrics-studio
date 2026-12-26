/**
 * The other ways to write one word, for a word that Suno sang wrong: with and without a dagesh, with and without the ו,
 * split into syllables, another reading, or in English letters. The original is always the way back.
 */
import { nakdanRaw, stripNikud, NIKUD_RE } from './nikud.js';
import { units, join, hardened, isRisky, forSuno, splitTag } from './sunoSpell.js';
import { transliterateHebrew } from './translit.js';
import { spelled, soften, picked } from './say.js';

const HOLAM = '\u05b9', KUBUTZ = '\u05bb', DAGESH = '\u05bc', PATAH = '\u05b7', SHVA = '\u05b0', SEGOL = '\u05b6';
const VOWEL = /[\u05b0-\u05bb\u05c7]/, FULL = /[\u05b1-\u05bb\u05c7]/;
const CHAR = /[א-ת\u05b0-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7a-zA-Z'’-]/;
const nfc = s => String(s).normalize('NFC');

/** the word that the caret is in: { a, b, text }, or null: also in a tag, and in an English word that was not Hebrew before */
export function wordAt(text, caret) {
  const from = text.lastIndexOf('\n', caret - 1) + 1, to = (text.indexOf('\n', caret) + 1 || text.length + 1) - 1;
  if (caret < from + splitTag(text.slice(from, to))[0].length) return null;
  let a = caret, b = caret;
  while (a > from && CHAR.test(text[a - 1])) a--;
  while (b < to && CHAR.test(text[b])) b++;
  while (a < b && /['’-]/.test(text[a])) a++;
  while (b > a && /['’-]/.test(text[b - 1])) b--;
  const word = text.slice(a, b);
  if (caret < a || caret > b || !word) return null;
  return /[א-ת]/.test(word) || picked(word) ? { a, b, text: word } : null;
}

/**
 * What the forms are made from: { pre, base, post }. base is the word itself; of a word with a hyphen that nobody here
 * wrote (בֵּית-סֵפֶר) it is the part at this place, and pre, post are the rest of it. A form that looks like a word
 * of its own (קוֹל) is taken as it is; one with a hyphen, or in English letters, by the word it was
 */
export function sourceOf(word, at, whole) {
  const was = (/-|^[^א-ת]+$/.test(word) && picked(word)) || soften(word, { whole });
  if (nfc(was) !== nfc(word) && !was.includes('-')) return { pre: '', base: was, post: '' };
  if (!word.includes('-') && !was.includes('-')) return { pre: '', base: word, post: '' };
  const w = word.split('-'), o = was.split('-'), here = word.slice(0, at).split('-').length - 1;
  let a = 0, z = 0;
  while (a < w.length && a < o.length && w[a] === o[a]) a++;
  while (z < w.length - a && z < o.length - a && w.at(-1 - z) === o.at(-1 - z)) z++;
  const own = here < a || here >= w.length - z, i = own ? here : a, j = own ? here + 1 : w.length - z;
  const pre = w.slice(0, i).join('-'), post = w.slice(j).join('-');
  return { pre: pre && pre + '-', base: own ? w[here] : o.slice(a, o.length - z).join('-'), post: post && '-' + post };
}
/** some of it has nikud, and most of it not yet: as good as a word without any */
export function isBare(word) {
  const all = units(word), u = all.slice(0, -1).map(([l, m], i) => [l, m, i]).filter(([l, m]) => m !== null && !'אהוי'.includes(l));
  return !NIKUD_RE.test(word) || (u.length > 0 && u.filter(([, m, i]) => !m && !isMater(all, i + 1)).length * 2 >= u.length);
}

const isMater = (u, i) => u[i]?.[0] === 'ו' && ((u[i][1].includes(DAGESH) && !VOWEL.test(u[i][1])) || (u[i][1].includes(HOLAM) && !!u[i - 1] && !VOWEL.test(u[i - 1][1] || '')));
/** the places where a syllable begins (מִדְבָּר → before בָּ) */
function cuts(u) {
  const out = [], furtive = i => i === u.length - 1 && 'חעה'.includes(u[i][0]) && u[i][1].includes(PATAH);
  let seen = false;
  for (let i = 0; i < u.length; i++) {
    if (isMater(u, i)) { seen = true; continue; }
    if (!(FULL.test(u[i][1] || '') || isMater(u, i + 1)) || furtive(i)) continue;
    if (seen) out.push(u[i][0] === 'ו' && u[i - 1][0] === 'ו' && !u[i - 1][1] ? i - 1 : i);      // מִצְ-ווָה
    seen = true;
  }
  return out;
}
const cutAt = (u, at) => u.map((x, i) => (at.includes(i) ? '-' : '') + join([x])).join('');

/** in English letters, the way it is said (רוּחַ → ruach) */
function latin(word) {
  const u = units(word), last = u.at(-1), said = transliterateHebrew(word);
  if (u.length < 3 || !last[1]?.includes(PATAH)) return said;
  return last[0] === 'ח' ? said.replace(/cha$/, 'ach') : last[0] === 'ה' ? said.replace(/ha$/, 'ah') : said;
}

/** the word with nikud → [{ id, list }]; every form is there once, and none is the word itself */
export function formsOf(word) {
  const seen = new Set([nfc(word)]), out = [], u = units(word);
  const row = (id, list) => {
    const l = list.map(nfc).filter(x => x && !seen.has(x) && seen.add(x));
    if (l.length) out.push({ id, list: l });
  };
  const change = (i, fn) => { const c = u.map(x => [...x]); fn(c, i); return join(c); };
  if (!NIKUD_RE.test(word)) return out;
  const dagesh = [], vav = [];
  if (isRisky(word)) dagesh.push(hardened(word));
  u.forEach(([l, m], i) => {
    if (!'בכפ'.includes(l) || m === null) return;
    if (l === 'כ') dagesh.push(change(i, c => { c[i][0] = m.includes(DAGESH) ? 'ק' : 'ח'; c[i][1] = i ? m : m.replaceAll(DAGESH, ''); }));
    dagesh.push(change(i, c => { c[i][1] = m.includes(DAGESH) ? m.replaceAll(DAGESH, '') : m + DAGESH; }));
  });
  u.forEach(([l, m], i) => {
    if (m === null) return;
    if (isMater(u, i)) {
      // the sound stays, and only the ו goes or loses its dot
      if (i && !VOWEL.test(u[i - 1][1] || '')) vav.push(change(i, c => { c[i - 1][1] += m.includes(HOLAM) ? HOLAM : KUBUTZ; c.splice(i, 1); }));
      vav.push(change(i, c => { c[i][1] = ''; }));
    } else if (l === 'ו' && VOWEL.test(m)) {
      if (i && u[i - 1][0] !== 'ו') vav.push(change(i, c => { c.splice(i, 0, ['ו', '']); }), change(i, c => { c[i] = ['ב', m.replaceAll(DAGESH, '')]; }));
    } else if (l !== 'ו' && (m.includes(HOLAM) || m.includes(KUBUTZ)) && u[i + 1]?.[0] !== 'ו') {
      const o = m.includes(HOLAM);
      vav.push(change(i, c => { c[i][1] = m.replaceAll(o ? HOLAM : KUBUTZ, ''); c.splice(i + 1, 0, ['ו', o ? HOLAM : DAGESH]); }));
    }
  });
  // what is heard: a kamatz that is said "o" is written so first (חָכְמָה → חוֹכְמָה)
  const heard = forSuno(word), h = units(heard), at = cuts(h), split = at.length ? cutAt(h, at) : '';
  row('dagesh', dagesh);
  row('vav', vav);
  row('gap', [split, ...(at.length > 1 && at.length < 4 ? at.map(i => cutAt(h, [i])) : [])]);
  const la = latin(heard), first = h[0][1]?.includes(SHVA) ? latin(heard.replace(SHVA, SEGOL)) : '';
  row('latin', [la, first, split && latin(split), /ch/.test(la) && la.replace(/ch/g, 'kh')].filter(Boolean));
  return out;
}

const asked = new Map();
/** the ways Dicta can read the word at this place in its line, the likeliest first ([] when it does not answer) */
export async function readings(before, word, after) {
  const pre = stripNikud(before), w = stripNikud(word), line = pre + w + stripNikud(after);
  if (!asked.has(line)) {
    if (asked.size > 60) asked.clear();
    asked.set(line, nakdanRaw(line).catch(() => { asked.delete(line); return []; }));
  }
  const raw = await asked.get(line);
  let at = 0;
  for (const x of Array.isArray(raw) ? raw : []) {
    const t = typeof x === 'string' ? x : x?.word || '';
    if (at === pre.length && t === w) return [...new Set((x.options || []).map(o => nfc(spelled(String(o).replace(/\|/g, '')))))].slice(0, 6);
    at += t.length;
  }
  return [];
}

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** the same word, written exactly so, in the words of a section: fn(text) → { n: how many, text: with the new form } */
export function everywhere(text, from, to) {
  let n = 0;
  const re = new RegExp(`(?<!${CHAR.source})${esc(from)}(?!${CHAR.source})`, 'g');
  const out = String(text || '').split('\n').map(l => { const [tag, rest] = splitTag(l); return tag + rest.replace(re, () => { n++; return to; }); }).join('\n');
  return { n, text: out };
}
