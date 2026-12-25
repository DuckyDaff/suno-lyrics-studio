/**
 * Words that Suno sings wrong, and how the user had them written: "sipur" that came out as "sifur" is written סִי-פּוּר.
 * A word that was fixed by itself is remembered, and written that way in the next songs too.
 */
import { get } from 'svelte/store';
import { persisted } from '../persist.js';
import { settings } from '../settings.js';
import { forSuno, onLines, splitPrefix, isRisky, hardened, HE_JOINED, HE_WORD } from './sunoSpell.js';

/** words: { the word as forSuno() writes it: 1 (always write it the other way) | 0 (only where it was asked for) } */
export const say = persisted('melodraft_say', { words: {} });
let words = {}, back = {};               // back: the other way of writing → the word
say.subscribe(s => { words = s.words || {}; back = Object.fromEntries(Object.keys(words).map(w => [hardened(w), w])); });

/** is nikud written for Suno (and not by the textbook) */
export const forSunoOn = () => get(settings).sunoNikud !== false;

/** the word with its core changed by fn(core), or null when fn has nothing to say about it */
function core(word, fn) {
  const whole = fn(word);
  if (whole) return whole;
  const [pre, w] = splitPrefix(word), r = pre && fn(w);
  return r ? pre + r : null;
}
/** a word that is remembered → the way to write it; anything else as it is */
const known = w => core(w, x => words[x] === 1 && hardened(x)) || w;
/** what goes into the song for a word that was just vocalized */
export const write = text => (forSunoOn() ? forSuno(text).replace(HE_WORD, known) : text);

/** a word written the other way → the word itself (הַסִי-פּוּר → הַסִיפּוּר), or null */
export const original = w => core(w, x => back[x]);
export const soften = text => String(text).replace(HE_JOINED, w => original(w) || w);
/** write it the other way again, for a word that was softened only to look at it */
export const harden = text => String(text).replace(HE_WORD, w => (isRisky(w) ? hardened(w) : w));

/** the words of a song that Suno may miss, and the ones that are written the other way already, each once: { risky: [[word, how]], done: [[how, word]] } */
export function sayList(text) {
  const risky = new Map(), done = new Map();
  onLines(text, l => l.replace(HE_JOINED, w => {
    const was = original(w);
    if (was) done.set(w, was);
    else for (const x of w.match(HE_WORD)) if (isRisky(x)) risky.set(x, hardened(x));
    return w;
  }));
  return { risky: [...risky], done: [...done] };
}

/** remember how these words are written; always: also in the next songs */
export function learn(list, always) {
  say.update(s => {
    const m = { ...s.words };
    for (const w of list) { const k = splitPrefix(w)[1] || w; m[k] = always || m[k] === 1 ? 1 : 0; }
    return { ...s, words: m };
  });
}
/** keep the way back, but do not write it like that by itself any more */
export const forget = w => say.update(s => ({ ...s, words: { ...s.words, [splitPrefix(w)[1] || w]: 0 } }));
/** write one word (and the same word with other letters before it) the other way, or back, wherever it is in the text */
export function rewrite(text, w, back = false) {
  const k = splitPrefix(w)[1] || w;
  return onLines(text, l => (back
    ? l.replace(HE_JOINED, x => { const o = original(x); return o && (splitPrefix(o)[1] || o) === k ? o : x; })
    : l.replace(HE_WORD, x => ((splitPrefix(x)[1] || x) === k && isRisky(x) ? hardened(x) : x))));
}
