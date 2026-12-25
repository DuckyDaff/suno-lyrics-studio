/**
 * How vocalized Hebrew is written for Suno. The sound stays exactly the same; what goes is what makes Suno guess:
 * a vowel that is only a dot (חֹדֶשׁ, שֻׁלְחָן) gets its ו back, a kamatz that is said "o" (כָּל, חָכְמָה) is written as "o",
 * and a dagesh that is not heard (הַשָּׁמַיִם) is dropped, so that the ones that are left (בּ כּ פּ) mean something.
 * Pure functions, no state (the choices of the user are in say.js).
 */
/** the nikud marks (the range has a maqaf and other punctuation in the middle, which are not nikud) */
const M = '\u05b0-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7';
export const MARKS = new RegExp(`[${M}]`, 'g');
export const HAS_MARK = new RegExp(`[${M}]`);
/** a Hebrew word with its marks; the second one takes parts joined with a hyphen as one word (סִי-פּוּר) */
export const HE_WORD = new RegExp(`[א-ת][א-ת${M}]*`, 'g');
export const HE_JOINED = new RegExp(`[א-ת][א-ת${M}]*(?:-[א-ת][א-ת${M}]*)*`, 'g');

const HOLAM = '\u05b9', KUBUTZ = '\u05bb', DAGESH = '\u05bc', METEG = '\u05bd', KAMATZ = '\u05b8', KATAN = '\u05c7', HATAF_KAMATZ = '\u05b3', SHVA = '\u05b0';
const VOWEL = /[\u05b0-\u05bb\u05c7]/;

/** text as [letter, marks]; what is not a Hebrew letter is an item of its own with marks null */
function units(text) {
  const out = [];
  for (const c of String(text)) {
    if (HAS_MARK.test(c) && out.length && out.at(-1)[1] !== null) out.at(-1)[1] += c;
    else out.push([c, /[א-ת]/.test(c) ? '' : null]);
  }
  return out;
}
const join = u => u.map(([l, m]) => l + (m || '')).join('').normalize('NFC');
const has = (u, m) => !!u && u[1] !== null && u[1].includes(m);
const drop = (u, ...ms) => { for (const m of ms) u[1] = u[1].replaceAll(m, ''); };

/**
 * One option of Dicta, asked for with "keepmetagim": a letter that was written, and that the textbook spelling
 * leaves out, is there with a meteg (חֹוֽדֶשׁ). Put it back to work: חוֹדֶשׁ.
 */
export function giveBack(option) {
  const u = units(String(option).replace(/\|/g, ''));
  for (let i = 0; i < u.length; i++) {
    if (!has(u[i], METEG)) continue;
    const p = u[i - 1];
    drop(u[i], METEG);
    if (VOWEL.test(u[i][1]) || has(u[i], DAGESH) || !p || p[1] === null) continue;
    // a doubled ו or י that is a consonant: the vowel goes on the second one (מִצְווָה, חִייַכְתָּ)
    if (u[i][0] === p[0] && (p[0] === 'ו' ? !has(p, HOLAM) && VOWEL.test(p[1]) : p[0] === 'י' && /[^\u05b4\u05bc]/.test(p[1]))) { u[i][1] = p[1].replaceAll(DAGESH, ''); p[1] = ''; continue; }
    if (u[i][0] !== 'ו') continue;
    if (has(p, KUBUTZ)) { drop(p, KUBUTZ); u[i][1] = DAGESH; }
    else for (const o of [HOLAM, KATAN, HATAF_KAMATZ]) if (has(p, o)) { drop(p, o); u[i][1] = HOLAM; break; }
  }
  return join(u);
}

/** words whose "o" everybody knows without a ו, so it stays that way */
const BARE_O = /^[ובכלמהש]{0,3}(?:משה|שלמה|פה|כה|איפה|כל)$/;
/** a kamatz that is said "o" and is not marked as one (words that were vocalized before, or by hand) */
const O_WORDS = /^[ובכלמהש]{0,3}(?:חכמ|תכני|אמנם|עצמ[הת]|צהרי|אזני)/;

function spellWord(word) {
  if (!HAS_MARK.test(word)) return word;
  const u = units(word), bare = u.map(x => x[0]).join(''), out = [];
  for (let i = 0; i < u.length; i++) {
    const x = u[i], n = u[i + 1];
    out.push(x);
    drop(x, METEG);
    // "kol" is never "kal"
    if (x[0] === 'כ' && has(x, KAMATZ) && i === u.length - 2 && n[0] === 'ל' && !n[1] && /^[ובכלמהש]{0,3}כל$/.test(bare)) { drop(x, KAMATZ); x[1] = HOLAM + x[1]; }
    // the first closed kamatz of חָכְמָה, or one before a hataf kamatz (צָהֳרַיִם)
    if (has(x, KAMATZ) && n && (has(n, HATAF_KAMATZ) || (has(n, SHVA) && O_WORDS.test(bare) && !out.slice(0, -1).some(y => has(y, KAMATZ) || has(y, HOLAM))))) { drop(x, KAMATZ); x[1] = KATAN + x[1]; }
    if (has(x, KATAN)) { drop(x, KATAN); if (BARE_O.test(bare)) x[1] = HOLAM + x[1]; else out.push(['ו', HOLAM]); }
    else if (has(x, KUBUTZ)) { drop(x, KUBUTZ); if (n?.[0] === 'ו' && !n[1]) n[1] = DAGESH; else out.push(['ו', DAGESH]); }
    else if (i === 0 && has(x, HATAF_KAMATZ) && n?.[0] !== 'ו') { drop(x, HATAF_KAMATZ); out.push(['ו', HOLAM]); }
    else if (x[0] !== 'ו' && has(x, HOLAM)) {
      const silent = n && !VOWEL.test(n[1]) && (n[0] === 'א' || (n[0] === 'ה' && i === u.length - 2));      // רֹאשׁ, פֹּה
      if (n?.[0] === 'ו' && !n[1]) { drop(x, HOLAM); n[1] = HOLAM; }
      else if (!silent && !BARE_O.test(bare)) { drop(x, HOLAM); out.push(['ו', HOLAM]); }
    }
    // only בּ כּ פּ sound different with a dagesh; in a ו without a vowel it is the vowel itself (וּ)
    if (has(x, DAGESH) && !'בכךפף'.includes(x[0]) && !(x[0] === 'ו' && !VOWEL.test(x[1]))) drop(x, DAGESH);
  }
  return join(out);
}
/** vocalized words the way Suno reads them best; words without nikud, and everything else, stay as they are */
export const forSuno = text => String(text).replace(HE_WORD, spellWord);
export const isTag = l => /^\s*\[/.test(l) || /^\s*(TITLE|STYLE):/i.test(l);
/** fn on every line of a song that is not a tag */
export const onLines = (text, fn) => String(text).split('\n').map(l => (isTag(l) ? l : fn(l))).join('\n');
export const spellForSuno = text => onLines(text, forSuno);

const bareOf = s => s.replace(MARKS, '');
/** the words whose vowel is only a dot: [[as it is, with its ו]], each one once */
export function thinWords(text) {
  const out = new Map();
  onLines(text, l => l.replace(HE_WORD, w => { const f = spellWord(w); if (bareOf(f) !== bareOf(w)) out.set(w, f); return w; }));
  return [...out];
}

/* ── where a dagesh is heard, and easy to miss ── */
/** the letters before the word itself: and, the, in, to, as, from, that. Their vowels tell them from the start of a word (לִבִּי, סַבָּא) */
const PREFIX = /^(?:ו[\u05b0\u05b7\u05b8]?)?(?:(?:כ\u05b0|לכ\u05b0|מ\u05b4)?ש\u05b6)?(?:ה\u05b7|[בלכ][\u05b0\u05b7]|מ[\u05b4\u05b5])?/;
const vowelsOnly = u => u.map(([l, m]) => l + (m || '').replace(/[\u05bc\u05c1\u05c2]/g, '')).join('');
/** where the word itself begins, after such letters */
function coreAt(u) {
  const n = (PREFIX.exec(vowelsOnly(u))?.[0] || '').replace(MARKS, '').length;
  return n && n < u.length - 1 ? n : 0;
}
/** a word → [the letters before it, the word itself] */
export function splitPrefix(word) { const u = units(word), n = coreAt(u); return [join(u.slice(0, n)), join(u.slice(n))]; }

/**
 * בּ כּ פּ inside a word right after a vowel (סִיפּוּר, מְחַכָּה): a reader who misses the dot says v, kh, f there. After a
 * closed syllable (מִדְבָּר), or at the start of the word (הַבַּיִת), the hard sound comes by itself. → places in the word
 */
function heard(u) {
  const at = [];
  for (let i = coreAt(u) + 1; i < u.length - 1; i++) if ('בכפ'.includes(u[i][0]) && has(u[i], DAGESH) && !has(u[i - 1], SHVA)) at.push(i);
  return at;
}
export const isRisky = word => HAS_MARK.test(word) && heard(units(word)).length > 0;
/** the word written so that the hard sound cannot be missed: כּ as ק, which is the same sound; בּ and פּ at the start of a syllable of their own */
export function hardened(word) {
  const u = units(word);
  for (const i of heard(u).reverse()) {
    if (u[i][0] === 'כ') { u[i][0] = 'ק'; drop(u[i], DAGESH); } else u.splice(i, 0, ['-', null]);
  }
  return join(u);
}
