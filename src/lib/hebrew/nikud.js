/**
 * Nikud via the Dicta Nakdan API (proxied by /api/nikud) + homograph (gender) handling.
 * Ported from the legacy app.
 */
import { get } from 'svelte/store';
import { song } from '../song.js';
import { MARKS, HAS_MARK, HE_WORD, giveBack, forSuno, spellForSuno, onLines, splitTag } from './sunoSpell.js';
import { forSunoOn, spelled, write, rewriteAll, soften, harden, saidIn, asInSong, isPicked, keepPicked, byWord, learnLike, genderIn } from './say.js';
/** the open song's "who sings to whom" ('' when not set) */
export const songVoice = () => get(song)?.voice || '';

// for Suno: keep (marked) the letters that the textbook spelling with nikud leaves out, and tell a kamatz that is said "o"
const NAKDAN_BODY = (t, all) => ({ task: 'nakdan', data: t, genre: 'modern', addmorph: false, ...(all ? { keepmetagim: true, keepqq: true } : {}) });

export const HEBREW_RE = /[א-ת]/;
export const NIKUD_RE  = HAS_MARK;

export function stripNikud(str) { return str.replace(MARKS, ''); }

const DOUBLED = /וו|יי/;
/**
 * Dicta's token array: [{word, sep, options:[...]}, …]; for Suno, the options hold every letter that was written.
 * A word that comes with its nikud keeps it. Dicta reads a doubled ו or י there as two (תִקְווָה → תִקְוָוָה), so the
 * option that is the word as it was sent goes first (kept: true); the textbook spelling has none of them, and gets the bare letters.
 */
export async function nakdanRaw(text) {
  const all = forSunoOn(), sent = new Map();
  if (all) for (const w of text.match(HE_WORD) || []) { const b = stripNikud(w); sent.has(b) ? sent.get(b).push(w) : sent.set(b, [w]); }
  else text = text.replace(HE_WORD, w => (DOUBLED.test(stripNikud(w)) ? stripNikud(w) : w));
  const resp = await fetch('/api/nikud', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(NAKDAN_BODY(text, all)),
  });
  if (!resp.ok) throw new Error('HTTP ' + resp.status);
  const raw = await resp.json();
  if (!all || !Array.isArray(raw)) return raw;
  return raw.map(x => {
    if (!x?.options?.length) return x;
    const pre = prefixOf(x), options = x.options.map(giveBack), w = sent.get(x.word)?.shift();
    if (!w || !HAS_MARK.test(w)) return { ...x, pre, options };
    const same = options.find(o => forSuno(o) === forSuno(w)) || (DOUBLED.test(x.word) ? w : null);
    return { ...x, pre, kept: !!same, options: same ? [same, ...options.filter(o => o !== same)] : options };
  });
}

/** the letters that Dicta reads before the word itself (הַ|לֵּב → ה); '' for בַּחוּרָה, which begins with a ב of its own */
function prefixOf(x) {
  const o = String(x?.options?.[0] || '');
  return x?.pre ?? (o.includes('|') ? stripNikud(o.split('|')[0]) : '');
}

/** Text with nikud (first option per word). */
export async function nakdan(text, voice = songVoice()) {
  return buildNikudText(await nakdanRaw(text), null, voice) || text;
}

/* ── homographs: same spelling, different nikud for masc / fem ───────────── */
export const HOMOGRAPH_DICT = {
  // בינוני קל / ל"ה — זכר: ֶה, נקבה: ָה
  'רוצה':  { masc: 'רוֹצֶה',    fem: 'רוֹצָה'    },
  'עושה':  { masc: 'עוֹשֶׂה',   fem: 'עוֹשָׂה'   },
  'רואה':  { masc: 'רוֹאֶה',    fem: 'רוֹאָה'    },
  'קונה':  { masc: 'קוֹנֶה',    fem: 'קוֹנָה'    },
  'בונה':  { masc: 'בּוֹנֶה',   fem: 'בּוֹנָה'   },
  'פונה':  { masc: 'פּוֹנֶה',   fem: 'פּוֹנָה'   },
  'עונה':  { masc: 'עוֹנֶה',    fem: 'עוֹנָה'    },
  'עולה':  { masc: 'עוֹלֶה',    fem: 'עוֹלָה'    },
  'שותה':  { masc: 'שׁוֹתֶה',   fem: 'שׁוֹתָה'   },
  'קורה':  { masc: 'קוֹרֶה',    fem: 'קוֹרָה'    },
  'צופה':  { masc: 'צוֹפֶה',    fem: 'צוֹפָה'    },
  'חוזה':  { masc: 'חוֹזֶה',    fem: 'חוֹזָה'    },
  'גולה':  { masc: 'גּוֹלֶה',   fem: 'גּוֹלָה'   },
  'בוכה':  { masc: 'בּוֹכֶה',   fem: 'בּוֹכָה'   },
  'יורה':  { masc: 'יוֹרֶה',    fem: 'יוֹרָה'    },
  'מורה':  { masc: 'מוֹרֶה',    fem: 'מוֹרָה'    },
  // בינוני פיעל / ל"ה
  'מנסה':  { masc: 'מְנַסֶּה',  fem: 'מְנַסָּה'  },
  'מחכה':  { masc: 'מְחַכֶּה',  fem: 'מְחַכָּה'  },
  'מגלה':  { masc: 'מְגַלֶּה',  fem: 'מְגַלָּה'  },
  'מקווה': { masc: 'מְקַווֶּה', fem: 'מְקַווָּה' },
  'משנה':  { masc: 'מְשַׁנֶּה', fem: 'מְשַׁנָּה' },
  'מכסה':  { masc: 'מְכַסֶּה',  fem: 'מְכַסָּה'  },
  // גוף שני עבר — קל: זכר תָּ, נקבה תְּ
  'הלכת':  { masc: 'הָלַכְתָּ',  fem: 'הָלַכְתְּ'  },
  'ידעת':  { masc: 'יָדַעְתָּ',  fem: 'יָדַעְתְּ'  },
  'אמרת':  { masc: 'אָמַרְתָּ',  fem: 'אָמַרְתְּ'  },
  'שמעת':  { masc: 'שָׁמַעְתָּ', fem: 'שָׁמַעְתְּ' },
  'שמרת':  { masc: 'שָׁמַרְתָּ', fem: 'שָׁמַרְתְּ' },
  'כתבת':  { masc: 'כָּתַבְתָּ', fem: 'כָּתַבְתְּ' },
  'אהבת':  { masc: 'אָהַבְתָּ',  fem: 'אָהַבְתְּ'  },
  'חשבת':  { masc: 'חָשַׁבְתָּ', fem: 'חָשַׁבְתְּ' },
  'פגשת':  { masc: 'פָּגַשְׁתָּ', fem: 'פָּגַשְׁתְּ' },
  'זכרת':  { masc: 'זָכַרְתָּ',  fem: 'זָכַרְתְּ'  },
  'שכחת':  { masc: 'שָׁכַחְתָּ', fem: 'שָׁכַחְתְּ' },
  'גמרת':  { masc: 'גָּמַרְתָּ', fem: 'גָּמַרְתְּ' },
  'נפלת':  { masc: 'נָפַלְתָּ',  fem: 'נָפַלְתְּ'  },
  'ישנת':  { masc: 'יָשַׁנְתָּ', fem: 'יָשַׁנְתְּ' },
  'נתת':   { masc: 'נָתַתָּ',    fem: 'נָתַתְּ'    },
  'לקחת':  { masc: 'לָקַחְתָּ',  fem: 'לָקַחְתְּ'  },
  'ישבת':  { masc: 'יָשַׁבְתָּ', fem: 'יָשַׁבְתְּ' },
  'עמדת':  { masc: 'עָמַדְתָּ',  fem: 'עָמַדְתְּ'  },
  'קמת':   { masc: 'קַמְתָּ',    fem: 'קַמְתְּ'    },
  'נסעת':  { masc: 'נָסַעְתָּ',  fem: 'נָסַעְתְּ'  },
  'ירדת':  { masc: 'יָרַדְתָּ',  fem: 'יָרַדְתְּ'  },
  'עזבת':  { masc: 'עָזַבְתָּ',  fem: 'עָזַבְתְּ'  },
  'נגעת':  { masc: 'נָגַעְתָּ',  fem: 'נָגַעְתְּ'  },
  'שרת':   { masc: 'שַׁרְתָּ',   fem: 'שַׁרְתְּ'   },
  // גוף שני עבר — ל"ה: זכר יתָ, נקבה ית
  'ראית':  { masc: 'רָאִיתָ',   fem: 'רָאִית'   },
  'רצית':  { masc: 'רָצִיתָ',   fem: 'רָצִית'   },
  'עשית':  { masc: 'עָשִׂיתָ',  fem: 'עָשִׂית'  },
  'בנית':  { masc: 'בָּנִיתָ',   fem: 'בָּנִית'   },
  'קנית':  { masc: 'קָנִיתָ',   fem: 'קָנִית'   },
  'שתית':  { masc: 'שָׁתִיתָ',  fem: 'שָׁתִית'  },
  'בכית':  { masc: 'בָּכִיתָ',   fem: 'בָּכִית'   },
  'עלית':  { masc: 'עָלִיתָ',   fem: 'עָלִית'   },
  'חיית':  { masc: 'חָיִיתָ',   fem: 'חָיִית'   },
  // פיעל ל"ה
  'ניסית': { masc: 'נִיסִּיתָ',  fem: 'נִיסִּית'  },
  'חיכית': { masc: 'חִיכִּיתָ',  fem: 'חִיכִּית'  },
  'ציפית': { masc: 'צִיפִּיתָ',  fem: 'צִיפִּית'  },
  // פיעל רגיל
  'דיברת': { masc: 'דִּיבַּרְתָּ', fem: 'דִּיבַּרְתְּ' },
  'בקשת':  { masc: 'בִּקַּשְׁתָּ', fem: 'בִּקַּשְׁתְּ' },
  'חיפשת': { masc: 'חִיפַּשְׁתָּ', fem: 'חִיפַּשְׁתְּ' },
  'ניגנת': { masc: 'נִיגַּנְתָּ', fem: 'נִיגַּנְתְּ' },
  // הפעיל
  'הבנת':  { masc: 'הֵבַנְתָּ',  fem: 'הֵבַנְתְּ'  },
  'הרגשת': { masc: 'הִרְגַּשְׁתָּ', fem: 'הִרְגַּשְׁתְּ' },
  'הבאת':  { masc: 'הֵבֵאתָ',   fem: 'הֵבֵאת'   },
  // התפעל
  'התחלת': { masc: 'הִתְחַלְתָּ', fem: 'הִתְחַלְתְּ' },
  'התעלת': { masc: 'הִתְעַלְתָּ', fem: 'הִתְעַלְתְּ' },
};

/** [{ word, masc, fem }] for words whose gender is ambiguous in the raw response. */
export function findGenderAmbiguous(rawData) {
  const out = [], seen = new Set();
  if (!Array.isArray(rawData)) return out;
  for (const item of rawData) {
    if (!item || item.sep) continue;
    const word = item.word ?? '';
    if (!word || seen.has(word)) continue;
    const pair = fromDict(word, item.options) || genderPair(item.options);
    if (!pair) continue;
    seen.add(word); out.push({ word, masc: spelled(pair.masc), fem: spelled(pair.fem) });
  }
  return out;
}

/** Rebuild the text from the raw response. choices: Map<originalWord, chosenNikud> */
/* ── who sings to whom: picks masculine / feminine forms by context ─────────── */
/** voice: 'm>f' | 'm>m' | 'f>m' | 'f>f' | '' — singer's gender > listener's gender */
export const VOICES = ['m>f', 'm>m', 'f>m', 'f>f'];
const parseVoice = v => (/^[mf]>[mf]$/.test(v || '') ? { from: v[0], to: v[2] } : null);

/** a clear masculine / feminine pair from two Dicta options, or null (only real gender endings count) */
// the endings, without a dagesh and without the dot of שׁ (their place among the marks differs between sources, and they say nothing here)
const M_END = /[תך]\u05b8$|\u05b6ה$/;                                  // הָלַכְתָּ, רָאִיתָ, שֶׁלְּךָ, עָלֶיךָ, רוֹצֶה
const F_END = /ת\u05b0$|\u05b4ית$|(?:[\u05b5\u05b8]|ו\u05b9|[תבחפ]\u05b4י)ך\u05b0$|\u05b7י\u05b4ך\u05b0$|\u05b8ה$|את$/;      // הָלַכְתְּ, רָאִית, בָּאת, שֶׁלָּךְ / בִּשְׁבִילֵךְ, כָּמוֹךְ, אָחִיךְ, עָלַיִךְ, רוֹצָה
const SECOND = /[תך]\u05b8$/;                                         // "you did", "your", "to you"
const plain = s => s.normalize('NFC').replace(/[\u05bc\u05c1\u05c2]/g, '');
/** words that Dicta reads as another one, which songs do not have (evacuated, served) */
const MISREAD = /^(?:פונה|שרת)$/;
/** the pair of a word in the list above; אהבת חיי is not "you loved", so only when Dicta reads the word as one of the two. guess: it does not, and the pair is right */
function fromDict(word, opts, kept) {
  const d = HOMOGRAPH_DICT[word], a = d && opts?.length ? plain(forSuno(String(opts[0]).replace(/\|/g, ''))) : '';
  if (!d || !a || [d.masc, d.fem].some(x => plain(forSuno(x)) === a)) return d || null;
  return MISREAD.test(word) && !kept ? { ...d, guess: true } : null;
}
/** me, to me, from me: before it stands what "you did" */
const ME = /^(?:אותי|לי|ממני|ממנו|בי|איתי|אותנו|לנו|בנו|איתנו)$/;
/** "you did" that Dicta reads as a noun (הַצָּלַת אותי), or at the start of a line as "to take" (לקחת לי את הלב): { masc, fem }, or null */
function youDid(opts, next, first) {
  const list = (opts || []).map(o => String(o).replace(/\|/g, '')), a = plain(list[0] || '');
  if (!ME.test(next) || !(/^(?:ו\u05b0|כ\u05b0ש\u05b6|ש\u05b6)?ה.*\u05b7ת$/.test(a) || (first && /^(?:לקחת|בקשת|ניצחת)$/.test(stripNikud(a))))) return null;
  const masc = list.find(o => /ת\u05b8$/.test(plain(o)));
  return masc ? { masc, fem: masc.normalize('NFC').replace(/\u05b8(?=\u05bc?$)/, '\u05b0') } : null;
}
/** words that end with ך of their own (מוֹשֵׁךְ is "pulls", and not "your …") */
const OWN_KAF = /^[ושהכלבמ]{0,3}(?:אל|[אתינ]חיי|נמש|נשפ|שיי|דור|מפור|מלא|תו|הול|מוש|שופ|הופ|חות|תומ|סומ|נוש|כור|סור)ך$/;
/**
 * What the two forms have in common: all the marks up to the ending. The vowel before a final ה or ך belongs to the
 * ending, and so does the one before יך; a shva or a hirik earlier may change places (שִׁמְךָ / שְׁמֵךְ).
 */
function stem(o) {
  const l = o.normalize('NFC').match(/[^\u05b0-\u05c7][\u05b0-\u05c7]*/g) || [], end = l.pop()?.[0];
  const open = k => { if (l.length >= k) l[l.length - k] = l.at(-k).replace(/[\u05b0-\u05bb\u05c7]/g, ''); };
  if (end !== 'ת') open(1);
  if (end === 'ך' && l.at(-1) === 'י') open(2);
  return l.join('').replace(/[\u05b0\u05b4]/g, '') + end;
}

/** "to you", "with you", "yours": the feminine ends with ָךְ, and with ֵךְ it is another word (לֵךְ, go). Everywhere else ֵךְ is the feminine (דַּרְכֵּךְ) */
const TO_YOU = /^(?!ו?ש?(?:מול|כול)ך)[ושהכמ]*(?:ל|ב|של|אות|אי?ת|עי?מ|אצל)ך$/;

/** the masculine / feminine pair among Dicta's first options (same letters, same word), or null */
function genderPair(opts) {
  if (!opts || opts.length < 2) return null;
  // a dot in the last ה is "her" (אוֹתָהּ), and never one of two forms
  const her = o => /ה\u05bc$/.test(o.normalize('NFC'));
  const list = opts.slice(0, 8).map(o => String(o).replace(/\|/g, '')).filter((o, i) => !i || !her(o));
  if (her(list[0])) return null;
  const a = list[0], s = stem(a), to = TO_YOU.test(stripNikud(a)), go = o => /\u05b5ך\u05b0$/.test(plain(o));
  if (OWN_KAF.test(stripNikud(a)) || (to && go(a))) return null;
  // נִבְנֶה (we will build) and נִבְנָה (was built) are two tenses, אֶעֱשֶׂה (I will do) has one form; קוֹרֵאת is a woman who reads, and has no form of "you"
  if (/^(?:ו[\u05b0\u05b7]?)?(?:ש\u05b6)?(?:נ\u05b4.*|[אית][\u05b0-\u05b8][א-ת][\u05b0-\u05b8][א-ת]\u05b6)ה$|ו\u05b9[א-ת]\u05b5את$/.test(plain(a))) return null;
  const all = re => list.filter(o => o !== a && re.test(plain(o)) && stem(o) === s);
  const other = re => { const l = all(re); return to ? l.find(o => !go(o)) : l.find(go) || l[0]; };
  if (M_END.test(plain(a))) { const f = other(F_END); if (f) return { masc: a, fem: f }; }
  if (F_END.test(plain(a))) { const m = other(M_END); if (m) return { masc: m, fem: a }; }
  return null;
}
/** Dicta sometimes offers only the masculine "you did" (חָזַרְתָּ / רָאִיתָ): derive the feminine form */
function pastPair(opts) {
  const a = opts && opts.length ? String(opts[0]).replace(/\|/g, '') : '';
  if (/ִיתָ$|אתָ$/.test(a)) return { masc: a, fem: a.replace(/ָ$/, '') };
  if (/ת[ָּ]{2}$/.test(a) && stripNikud(a).length >= 3 && stripNikud(a) !== 'את') return { masc: a, fem: a.replace(/ת[ָּ]{2}$/, 'תְּ') };
  return null;
}
/** 2nd person (past "you did", "your", "you" suffixes) agrees with the listener */
const secondPerson = p => SECOND.test(plain(p.masc));
/** words that may stand between "I" and what it does */
const ADVERBS = new Set('לא עוד כבר רק תמיד עדיין גם שוב פה כאן ממש כך מאוד לבד פשוט באמת היום עכשיו הלילה אולי בטח כל הזמן הכי יותר קצת אף פעם אז לעולם'.split(' '));
/** a verb that a singer says about themself also without "I" (מחכה לך), and not a noun or a word about something else (מפה, מאה, אדומה; מה קורה, לא משנה) */
const DOES = /^(?:ו[\u05b0\u05b7]?)?(?:ש\u05b6)?(?:מ[\u05b0\u05b2][א-ת][\u05b5\u05b7\u05b8]ו?[א-ת]|מ\u05b4[א-ת]\u05b0[א-ת][\u05b7\u05b8][א-ת]|מ\u05b7[א-ת]\u05b0[א-ת]|[א-ת]ו\u05b9[א-ת])[\u05b6\u05b8]ה$/;
const NOT_ME = /^[ושה]*(?:קורה|משנה|עולה|מורה|חוזה|רובה|הווה|לווה|קולה|תודה|אופנה|נראה)$/;
const doesIt = pair => DOES.test(plain(pair.masc)) && !NOT_ME.test(stripNikud(pair.masc));
const PRON = { 'אני': 'from', 'אנוכי': 'from', 'אתה': 'm', 'את': 'f', 'הוא': 'm', 'היא': 'f' };
/** nouns that look like such a verb, when no "I" stands before them: עונה חדשה, מראה שבורה */
const THING = /^[ושהבלכמ]*(?:עונה|מראה|יונה|הורה|משקה|מחזה|סופה)$/;
/** what may stand between a noun and what it does, and words after which a noun is not the one who does it */
const OF = /^(?:שלי|שלך|שלו|שלה|שלנו|שלהם|הזה|הזאת|הזו|ההוא|ההיא)$/, AFTER = /^(?:על|עם|של|בלי|אל|ליד|מול|תחת|אחרי|לפני|בין|עד|כמו|מתוך|בתוך|את)$/;
/** she: הוֹלֶכֶת, שׁוֹמַעַת, קוֹרֵאת, מְחַפֶּשֶׂת, מַצְלִיחָה */
const HERS = /^(?:ו[\u05b0\u05b7]?)?(?:ש\u05b6)?(?:[א-ת]ו\u05b9[א-ת](?:\u05b6[א-ת]\u05b6|\u05b7[א-ת]\u05b7|\u05b5א)ת|מ[\u05b0\u05b4\u05b2][א-ת\u05b0-\u05bb]*(?:\u05b6[א-ת]\u05b6|\u05b7[א-ת]\u05b7)ת|נ\u05b4[א-ת]\u05b0[א-ת]\u05b6[א-ת]\u05b6ת|מ\u05b7[א-ת][\u05b0\u05b2][א-ת]\u05b4י[א-ת]\u05b8ה)$/;
const HER_WORDS = /^ו?ש?(?:שמחה|עייפה|חזקה|עצובה|זקנה|בודדה|חכמה|מאוהבת)$/;
/** does the line say that the one who sings is a woman? not a word about someone else: אותך רוקדת, ואת שותקת */
const herLine = line => line.some((w, i) => (HERS.test(plain(w)) || HER_WORDS.test(stripNikud(w))) && !/^ו?(?:כש|ש)?(?:את|אותך|אותה|היא|הוא)$/.test(stripNikud(line[i - 1] || '')));
const pronoun = w => PRON[w] || PRON[w.replace(/^ו?(?:כש|ש)?/, '')];

/** the same for words outside the list: אני שרה, אני כבר לא בטוחה, להיות רגועה */
const herSelf = line => line.some((w, i) => {
  if (!/\u05b8ה$/.test(plain(w)) || DOES.test(plain(w)) || /^ה/.test(stripNikud(w))) return false;
  let k = i - 1;
  while (k >= 0 && ADVERBS.has(stripNikud(line[k]))) k--;
  return /^ו?(?:כש|ש)?(?:אני|להיות)$/.test(stripNikud(line[k] || ''));
});
/** to me, with you, about him, in me: never the one who does it */
const TO_WHOM = /^ש?(?:ב|ל|אות|אי?ת|עי?מ|אצל|ליד|מול|ממנ?|בשביל|בגלל|בזכות|בתוכ|אל|על|אחר|בלעד|לפנ|בינ)(?:י|יי|ך|יך|ייך|ו|יו|ה|יה|נו|ינו|כם|יכם|הם|יהם)$/;
/** when: כבר שנים, שבוע שלם, הלילה */
const TIME = /^ו?(?:שעות|שנים|ימים|לילות|שעה|שנה|שבוע|שבועות|חודש|חודשים|יום|לילה|בוקר|ערב|דקה|רגע|מחר|אתמול|יומם)$/, WHOLE = /^(?:שלם|שלמה|שלמים|שלמות|אחד|אחת)$/;
const WHEN = /^ה(?:לילה|יום|ערב|בוקר|פעם|ביתה|חוצה|שנה|קיץ|חורף|שבוע)$/, ALWAYS = /^ה(?:זמן|לילה|יום|חיים|שבוע|שנה|קיץ|חורף|דרך|לילות|ימים|שנים)$/;
const CALL = /^(?:בייבי|מאמי|מותק)$/, KIN = /^(?:אמא|אבא|סבא|סבתא|מישהו|מישהי)$/;
/** I saw you waiting: the verb after it is what you do */
const SEE = /^[ושכ]*(?:רואה|ראיתי|לראות|אראה|שומעת?|שמעתי|לשמוע|אשמע|מצאתי|תפסתי|דמיינתי|מדמיינת?|זוכרת?|זכרתי|השארתי|עזבתי|פגשתי)$/;
const isEt = w => /^א\u05b6ת$/.test(plain(w));                          // אֶת is not "you"
/**
 * Who does what the verb says? words: the ones before it in the line, [{ t, bare, pre: the letters Dicta reads before it, verb }].
 * 'noun' (הלב שלי עוד מחכה: Dicta has read the verb together with it), 'from' | 'm' | 'f' for a pronoun, or null when the line does not say.
 * and: the verb begins with "and", so the one who does it stands before the verb that comes first
 */
function doer(words, and) {
  let far = and;                                                        // past a place, a time or another verb only a clear noun counts
  const at = k => words[k]?.bare || '', always = k => /^ו?כל$/.test(at(k - 1)) && ALWAYS.test(at(k));          // כל הלילה is when, and not who
  for (let k = words.length - 1; k >= 0; k--) {
    const { t, bare, pre, verb } = words[k], p = pre.replace(/^ו?(?:כש|ש)?/, ''), who = isEt(t) ? null : pronoun(bare);
    if (who) return who;
    if (always(k) || always(k + 1) || (ADVERBS.has(bare.replace(/^ו/, '')) && !/^ה(?:לילה|זמן)$/.test(bare)) || OF.test(bare) || verb) continue;
    if (TIME.test(bare) || CALL.test(bare) || (WHOLE.test(bare) && TIME.test(at(k - 1))) || TO_WHOM.test(bare) || /[בלכמ]/.test(p) || AFTER.test(bare)) { far = true; continue; }
    if (AFTER.test(at(k - 1)) && (far || at(k - 1) !== 'את')) { far = true; k--; continue; }                 // the boy with the hat wants
    if (!far || (p === 'ה' && !WHEN.test(bare)) || KIN.test(bare.replace(/^ו?(?:כש|ש)?(?=.{3})/, '')) || OF.test(at(k + 1))) return 'noun';
  }
  return null;
}
/**
 * 'masc' | 'fem' for a gendered word, from the voice and the one who does it in the line, or null: then it stays as
 * Dicta read it in its sentence. words, cut: the words before it in the line, and how many of them stand before the last comma;
 * read: the gender Dicta chose; line: the whole line as Dicta read it. With no voice, what the singer does is masculine, and the bar
 * above the words changes it; unless another word in the line shows that she is a woman (הוֹלֶכֶת וּמְחַכָּה)
 */
function chooseGender(pair, { words, cut }, v, read, line) {
  const you = () => (!v ? null : v.to === 'f' ? 'fem' : 'masc');
  if (secondPerson(pair)) return you();
  const own = doesIt(pair), her = !v && own && read === 'fem' && (herLine(line) || herSelf(line));
  const from = v?.from || (own && !her ? 'm' : null), of = who => { const g = who === 'from' ? from : who; return !g ? null : g === 'f' ? 'fem' : 'masc'; };
  if (own) {
    let j = words.length - 1;
    while (j > 0 && ADVERBS.has(words[j].bare)) j--;
    if (words[j]?.bare === 'אותך' && SEE.test(words[j - 1]?.bare || '')) return you();
    const and = /^ו/.test(stripNikud(pair.masc)), who = doer(and ? words : words.slice(cut), and);
    if (who) return who === 'noun' ? null : of(who);
  }
  for (let k = words.length - 1; k >= Math.max(0, words.length - 3); k--) {
    const who = isEt(words[k].t) ? null : pronoun(words[k].bare);
    if (who) return of(who);
    if (!own && !ADVERBS.has(words[k].bare)) break;
  }
  // songs speak in the first person by default
  return !from || !own || THING.test(stripNikud(pair.masc)) ? null : from === 'f' ? 'fem' : 'masc';
}

/** tokens with a flag for words whose form depends on gender */
function buildTokens(rawData, choices, voice) {
  return tokens(rawData, choices, voice).map(x => ({ ...x, t: write(x.t) }));
}
function tokens(rawData, choices, voice) {
  const v = parseVoice(voice), first = x => String(x?.options?.[0] || x?.word || '').replace(/\|/g, '');
  const out = [], text = x => (typeof x === 'string' ? x : x?.sep ? x.word || '' : ''), nl = x => text(x).includes('\n');
  const lines = [[]];
  for (const x of rawData) { if (nl(x)) lines.push([]); else if (x?.word && !x.sep) lines.at(-1).push(first(x)); }
  let line = { words: [], cut: 0 }, at = 0;
  const put = (t, item, pair) => { out.push(pair ? { t, g: true } : { t }); line.words.push({ t, bare: stripNikud(t), pre: prefixOf(item), verb: !!pair && doesIt(pair) }); };
  /** the word after this one, when nothing but a space is between them */
  const next = i => { while (/^[^\S\n]+$/.test(text(rawData[++i]))); return text(rawData[i]) ? '' : stripNikud(rawData[i]?.word || ''); };
  rawData.forEach((item, i) => {
    if (!item || (typeof item !== 'string' && typeof item !== 'object')) return;
    if (typeof item === 'string' || item.sep) {
      out.push({ t: text(item) });
      if (nl(item)) { line = { words: [], cut: 0 }; at++; } else if (/[,.!?;:…–—()"]/.test(text(item))) line.cut = line.words.length;
      return;
    }
    const word = item.word ?? '', chosen = choices?.get(word);
    if (chosen) return put(chosen, item);
    const pair = (!item.kept && youDid(item.options, next(i), !line.words.length)) || fromDict(word, item.options, item.kept) || genderPair(item.options) || (v ? pastPair(item.options) : null);
    if (pair) {
      const read = !pair.guess && F_END.test(plain(first(item))) ? 'fem' : 'masc';
      // a word that came with its nikud has its gender already (the user picked it in the bar)
      return put(pair[(!item.kept && chooseGender(pair, line, v, read, lines[at])) || read], item, pair);
    }
    put(item.options?.length ? first(item) : item.nakdan || item.withNikud || word, item);
  });
  return out;
}

export function buildNikudText(rawData, choices, voice = '') {
  if (!Array.isArray(rawData)) return typeof rawData === 'string' ? rawData : '';
  return buildTokens(rawData, choices, voice).map(x => x.t).join('').trim();
}

/**
 * Re-vocalize only the gendered words of a text for a new "who sings to whom", keeping every
 * other word exactly as it is (the user's own nikud included). whole: the song, when the text is one section of it. Returns { text, changed }.
 */
export async function regenderLyrics(text, voice, whole = String(text || '')) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  const idx = [];
  lines.forEach((l, i) => { if (HEBREW_RE.test(splitTag(l)[1])) idx.push(i); });
  if (!idx.length) return { text, changed: 0 };
  const raw = await nakdanRaw(idx.map(i => toRead(splitTag(lines[i])[1], whole)).join('\n'));
  if (!Array.isArray(raw)) return { text, changed: 0 };
  const MARK = '\u0001';
  const marked = buildTokens(raw, null, voice).map(x => (x.g ? MARK + x.t : x.t)).join('').split('\n');
  if (marked.length !== idx.length) return { text, changed: 0 };
  let changed = 0;
  idx.forEach((li, k) => {
    const [tag, rest] = splitTag(lines[li]), a = rest.split(/(\s+)/), b = marked[k].split(/(\s+)/);
    if (a.length !== b.length) return;
    lines[li] = tag + a.map((w, j) => {
      if (!b[j].includes(MARK) || (w.includes('-') && isPicked(w))) return w;
      const nw = b[j].replace(MARK, ''), soft = soften(w, { whole });
      if (nw === w || nw === write(soft)) return w;             // the same form, only written in another way
      changed++;
      if (soft === w) return nw;
      learnLike(soften(nw), soft);
      return harden(soften(nw));
    }).join('');
  });
  return { text: lines.join('\n'), changed };
}

/** the bare letters for Dicta, in the spelling that says the most (חֹדֶשׁ → חודש, and not חדש) */
const toRead = (line, whole = line) => stripNikud(spelled(soften(line, { whole })));

/** Hebrew words (2+ letters) that carry no nikud at all; tags do not count */
export function unvocalizedWords(text) {
  return String(text || '').split('\n').map(l => splitTag(l)[1]).join('\n').split(/\s+/).filter(w => /[א-ת]{2,}/.test(w) && !NIKUD_RE.test(w));
}
/** keep words that already carry nikud (user picks, deliberate fixes); take Dicta's version for bare ones */
function keepVocalized(orig, voc) {
  const a = orig.split(/(\s+)/), b = String(voc || '').split(/(\s+)/);
  if (a.length !== b.length) return voc || orig;
  return a.map((w, i) => (NIKUD_RE.test(w) || !/[א-ת]/.test(w) ? w : b[i])).join('');
}
const lineNeedsNikud = l => unvocalizedWords(l).length > 0;

async function nakdanLineRetry(line, voice) {
  for (let i = 0; i < 2; i++) {
    try { const r = await nakdan(line, voice); if (r && !unvocalizedWords(r).length) return r; if (i === 1 && r) return r; }
    catch (e) { if (i === 1) throw e; }
    await new Promise(r => setTimeout(r, 400));
  }
  return line;
}

/**
 * Vocalize a whole Suno-formatted lyrics text, written the way Suno reads best (see sunoSpell.js; with
 * own: false only the words that had no nikud are touched). Section tags, TITLE:/STYLE: lines and
 * lines without Hebrew are left untouched. Pass 1 sends everything in one request;
 * pass 2 re-runs (sequentially, with a retry) any line that still has bare Hebrew words,
 * so a hiccup at Dicta cannot leave half a song unvocalized. When three lines in a row fail the service is
 * down, and the rest stays bare rather than keeping everyone waiting. onProgress(done, total).
 * whole: the words around the text, when it is only a part of the song.
 */
export async function nikudLyrics(text, onProgress, voice = songVoice(), { own = true, whole = text } = {}) {
  // the words that came with nikud first: afterwards a מְחַקָּה that was written here could not be told from a textbook ק
  return vocalizeBare(own && forSunoOn() ? rewriteAll(text, { whole }) : text, onProgress, voice, whole);
}
async function vocalizeBare(text, onProgress, voice, whole) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  const idx = [];
  lines.forEach((l, i) => { if (lineNeedsNikud(l)) idx.push(i); });
  if (!idx.length) return text;
  onProgress?.(0, idx.length);
  const words = i => splitTag(lines[i])[1], put = (i, voc) => { const [tag, rest] = splitTag(lines[i]); lines[i] = tag + keepVocalized(rest, voc); };
  try {
    const raw = await nakdanRaw(idx.map(i => toRead(words(i), whole)).join('\n'));
    const out = buildNikudText(raw, null, voice).split('\n');
    if (out.length === idx.length) idx.forEach((i, k) => put(i, out[k]));
  } catch {}
  // pass 2: whatever is still bare, line by line
  const left = idx.filter(i => lineNeedsNikud(lines[i]));
  onProgress?.(idx.length - left.length, idx.length);
  let k = 0, failed = 0;
  for (const i of left) {
    if (failed === 3) break;
    try { put(i, await nakdanLineRetry(toRead(words(i), whole), voice)); failed = 0; } catch { failed++; }
    onProgress?.(idx.length - left.length + (++k), idx.length);
  }
  return lines.join('\n');
}

/**
 * Nikud a text; returns { text, ambiguous }. Everything is vocalized anew, except the way of writing that the user
 * chose for a word (סִי-פּוּר); with bare: true only the words that have no nikud are. whole: the words around it, when it is only a part.
 * Dicta keeps the nikud that a word comes with; with fresh: true it is taken off first, so old mistakes do not stay.
 */
export async function nikudWithHomographs(text, voice = songVoice(), { bare = false, fresh = false, whole = text } = {}) {
  const on = forSunoOn(), raw = await nakdanRaw(fresh ? onLines(text, l => toRead(l, whole)) : on ? spellForSuno(soften(text, { whole })) : soften(text, { whole }));
  let out = buildNikudText(raw, null, voice) || text;
  const was = text.trim().split('\n'), now = out.split('\n');
  if (was.length === now.length) out = now.map((l, i) => {
    const [tag, rest] = splitTag(was[i]), voc = tag ? splitTag(l)[1] : l;
    return tag + (rest && (bare ? keepVocalized(rest, voc) : keepPicked(rest, voc)));
  }).join('\n');
  if (!bare && on) {
    // every place stays the way it was written there: one that is written the other way does not change the rest
    const old = text.trim().split('\n'), lines = out.split('\n');
    const same = old.length === lines.length && lines.map((l, i) => byWord(old[i], l, (a, b) => { const k = a.includes('-') || /ק/.test(a) ? saidIn(a, whole) : []; return k.length ? asInSong(b, k) : b; }));
    out = same && same.every(l => l !== null) ? same.join('\n') : asInSong(out, saidIn(text, whole));
  }
  return { text: out, ambiguous: findGenderAmbiguous(raw).filter(a => genderIn(out, a)) };
}
