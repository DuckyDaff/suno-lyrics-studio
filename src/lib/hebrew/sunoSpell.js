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

const HOLAM = '\u05b9', KUBUTZ = '\u05bb', DAGESH = '\u05bc', METEG = '\u05bd', KAMATZ = '\u05b8', KATAN = '\u05c7', HATAF_KAMATZ = '\u05b3', SHVA = '\u05b0', PATAH = '\u05b7';
const VOWEL = /[\u05b0-\u05bb\u05c7]/;

/** text as [letter, marks]; what is not a Hebrew letter is an item of its own with marks null */
export function units(text) {
  const out = [];
  for (const c of String(text)) {
    if (HAS_MARK.test(c) && out.length && out.at(-1)[1] !== null) out.at(-1)[1] += c;
    else out.push([c, /[א-ת]/.test(c) ? '' : null]);
  }
  return out;
}
export const join = u => u.map(([l, m]) => l + (m || '')).join('').normalize('NFC');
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
/**
 * A kamatz that is said "o" and is not marked as one (words that were vocalized before, or by hand): on the first letter
 * of these words. Not עצמה: she closed (עָצְמָה) her eyes, and Dicta marks the other one, which is power, by itself.
 */
const O_WORDS = /^([ובכלמהש]{0,3})(?:חכמ|תכני|אמנם|עצמת|צהרי|אזני|חפשי|קרב[נן]|חדשי|אבדן|אפנ[הת])/;
/** the kamatz of "the", "in the", "to the" before a word that begins with "o" (הָאֳנִיָּה) is an "a"; the one of a passive verb (הָעֳבַר) is not */
function article(u, i) {
  return 'הבלכ'.includes(u[i][0]) && u.slice(0, i).every(y => 'ושמכל'.includes(y[0])) && 'אע'.includes(u[i + 1][0])
    && !has(u[i + 2], PATAH) && !(u.length - i === 4 && u.at(-1)[0] === 'ה');
}

function spellWord(word) {
  if (!HAS_MARK.test(word)) return word;
  const u = units(word), bare = u.map(x => x[0]).join(''), out = [], o = O_WORDS.exec(bare)?.[1].length ?? -1;
  for (let i = 0; i < u.length; i++) {
    const x = u[i], n = u[i + 1];
    out.push(x);
    drop(x, METEG);
    // "kol" is never "kal"
    if (x[0] === 'כ' && has(x, KAMATZ) && i === u.length - 2 && n[0] === 'ל' && !n[1] && /^[ובכלמהש]{0,3}כל$/.test(bare)) { drop(x, KAMATZ); x[1] = HOLAM + x[1]; }
    // the first closed kamatz of חָכְמָה, or one before a hataf kamatz (צָהֳרַיִם)
    if (has(x, KAMATZ) && has(n, HATAF_KAMATZ) && article(u, i)) { drop(n, HATAF_KAMATZ); n[1] = HOLAM + n[1]; }
    else if (has(x, KAMATZ) && (has(n, HATAF_KAMATZ) || (i === o && has(n, SHVA)))) { drop(x, KAMATZ); x[1] = KATAN + x[1]; }
    if (has(x, KATAN)) { drop(x, KATAN); if (BARE_O.test(bare)) x[1] = HOLAM + x[1]; else out.push(['ו', HOLAM]); }
    else if (has(x, KUBUTZ)) { drop(x, KUBUTZ); if (n?.[0] === 'ו' && !n[1]) n[1] = DAGESH; else out.push(['ו', DAGESH]); }
    else if (i === 0 && has(x, HATAF_KAMATZ) && n?.[0] !== 'ו') { drop(x, HATAF_KAMATZ); out.push(['ו', HOLAM]); }
    else if (x[0] !== 'ו' && has(x, HOLAM)) {
      const silent = n && !VOWEL.test(n[1]) && (n[0] === 'א' || (n[0] === 'ה' && i === u.length - 2));      // רֹאשׁ, פֹּה
      if (n?.[0] === 'ו' && !n[1]) { drop(x, HOLAM); n[1] = HOLAM; }
      else if (!silent && !BARE_O.test(bare)) { drop(x, HOLAM); out.push(['ו', HOLAM]); }
    }
    // a consonant ו before וֹ or וּ: with its dagesh it would be read as one more "u" (לְקַוּוֹת, כִּיוּוּן)
    const p = out[out.indexOf(x) - 1];
    if (x[0] === 'ו' && has(x, DAGESH) && !VOWEL.test(x[1]) && n?.[0] === 'ו' && (has(n, HOLAM) || (has(n, DAGESH) && !VOWEL.test(n[1])))
      && p && (VOWEL.test(p[1]) || (p[0] === 'י' && !p[1]) || (p[0] === 'ו' && has(p, DAGESH)))) drop(x, DAGESH);
    // only בּ כּ פּ sound different with a dagesh; in a ו without a vowel it is the vowel itself (וּ)
    if (has(x, DAGESH) && !'בכךפף'.includes(x[0]) && !(x[0] === 'ו' && !VOWEL.test(x[1]))) drop(x, DAGESH);
  }
  return join(out);
}
/** vocalized words the way Suno reads them best; words without nikud, and everything else, stay as they are */
export const forSuno = text => String(text).replace(HE_WORD, spellWord);
/** what may stand after a tag and is still part of it: x2, (פעמיים) */
const TIMES = /^(?:\(?\s*(?:[x×]\s*\d+|\d+\s*[x×])\s*\)?|\([^)\n]*(?:פעמי|repeat|twice)[^)\n]*\))\s*$/i;
/** a line → [its tag, its words]; most lines have only one of the two, but "[Chorus] שלום" has both */
export function splitTag(l) {
  if (/^\s*(TITLE|STYLE):/i.test(l)) return [l, ''];
  const tag = /^\s*(?:\[[^\]\n]*\]\s*)+/.exec(l)?.[0] || (/^\s*\[/.test(l) ? l : ''), rest = l.slice(tag.length);
  return tag && TIMES.test(rest) ? [l, ''] : [tag, rest];
}
/** fn on the words of every line of a song (the tags stay as they are) */
export const onLines = (text, fn) => String(text).split('\n').map(l => { const [tag, rest] = splitTag(l); return tag + (rest && fn(rest)); }).join('\n');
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
const PREFIX = new RegExp('^(?:ו[\u05b0\u05b7\u05b8]?)?(?:(?:ש\u05b6)?(?:(?:ל\u05b4?)?כ\u05b0\u05bc?|מ\u05b4)?ש\u05b6)?(?:'
  + '(?:מ\u05b5)?ה(?:\u05b7|\u05b8(?=[אהחער][\u05b1-\u05bbוי]))'                                    // the, from the; before a throat letter with a kamatz (הָרַכֶּבֶת)
  + '|[בלכ](?:[\u05b0\u05b7]|\u05b8(?=[אהחער][\u05b1-\u05bbוי])|\u05b4(?=[א-ת]\u05b0(?!\u05bc)))'      // in, to, as; before a shva with a hirik (בִּמְסִיבָּה)
  + '|מ[\u05b4\u05b5])?');
/** words that begin with letters of their own that only look like these (הַכָּרָה is not "the" and a word) */
const WHOLE = /^(ו?ש?)(?:כפר[הת]|כפית|כפיות|כפות|כפיי?ם|לפיד(?:ים|י)?|כביר(?:ה|ים|ות)?|כב[דהיו]|הכה|הכר[הת]|הבט[הת]|הבע[הת]|הבט|הביט[יו]?)$/;
/** the letters with their vowels; a dagesh only after a shva, where the hirik above asks for it */
const vowelsOnly = u => u.map(([l, m]) => (l + (m || '')).normalize('NFC').replace(/[\u05c1\u05c2]/g, '').replace(/^([^\u05b0]*)\u05bc/, '$1')).join('');
/** where the word itself begins, after such letters */
function coreAt(u) {
  const own = WHOLE.exec(u.map(x => x[0]).join(''));
  if (own) return own[1].length;
  const n = (PREFIX.exec(vowelsOnly(u))?.[0] || '').replace(MARKS, '').length;
  return n && n < u.length - 1 ? n : 0;
}
/** a word → [the letters before it, the word itself] */
export function splitPrefix(word) { const u = units(word), n = coreAt(u); return [join(u.slice(0, n)), join(u.slice(n))]; }

/**
 * בּ כּ פּ inside a word right after a vowel (סִיפּוּר, מְחַכָּה): a reader who misses the dot says v, kh, f there. After a
 * closed syllable (מִדְבָּר), or at the start of the word (הַבַּיִת), the hard sound comes by itself. → places in the word.
 * from: where the word itself begins, for one that has already lost the letters before it
 */
function heard(u, from = coreAt(u)) {
  const at = [], said = i => u.slice(i).some(([l, m]) => l === 'ו' || l === 'י' || /[\u05b1-\u05bb\u05c7]/.test(m || ''));
  for (let i = from + 1; i < u.length - 1; i++) if ('בכפ'.includes(u[i][0]) && has(u[i], DAGESH) && !has(u[i - 1], SHVA) && said(i)) at.push(i);
  return at;
}
export const isRisky = word => HAS_MARK.test(word) && heard(units(word)).length > 0;
/**
 * The word written so that the hard sound cannot be missed: כּ as ק, which is the same sound; בּ and פּ with a hyphen,
 * at the start of a syllable (סִי-פּוּר) or at the end of one (חִיבְּ-קָה). The ק keeps the dagesh, which no other ק has
 * here: that is how מְחַקָּה (waits) is told from מְחַקָה (imitates), and finds its way back.
 */
export function hardened(word, from) {
  const u = units(word);
  for (const i of heard(u, from).reverse()) {
    if (u[i][0] === 'כ') u[i][0] = 'ק'; else u.splice(has(u[i], SHVA) ? i + 1 : i, 0, ['-', null]);
  }
  return join(u);
}
