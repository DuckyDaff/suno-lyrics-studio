/** Suno model versions and their character limits. */
import { derived, get } from 'svelte/store';
import { persisted } from './persist.js';

/** what we know without asking Suno */
const KNOWN = [
  { id: 'v6.1', style: 1000, lyrics: 5000 },
  { id: 'v6',   style: 1000, lyrics: 5000 },
  { id: 'v5.5', style: 1000, lyrics: 5000 },
  { id: 'v5',   style: 1000, lyrics: 5000 },
  { id: 'v4.5', style: 1000, lyrics: 5000 },
  { id: 'v4',   style: 200,  lyrics: 3000 },
  { id: 'v3.5', style: 120,  lyrics: 3000 },
];
/** what the connected Suno account has, as last seen (see sunoLink.js); an empty list: never seen */
export const sunoLive = persisted('melodraft_suno_live', { list: [], style: 0, lyrics: 0 });

const parts = id => { const [, a, b, kind] = /^v(\d+)(?:\.(\d+))?(?:-(.+))?$/.exec(id) || [0, 0, 0, '?']; return [+a, +(b || 0), !kind ? 0 : kind === 'mini' ? 2 : 1]; };
/** newest first; within a version: the plain one, its variants, mini */
export const byVersion = (x, y) => { const [a, b] = [parts(x), parts(y)]; return b[0] - a[0] || b[1] - a[1] || a[2] - b[2]; };
const LABEL = id => 'Suno ' + id;

/** [{ id, label, style, lyrics }], newest first */
export const sunoVersions = derived(sunoLive, ({ list, style, lyrics }) => (list?.length ? [...list].sort(byVersion).map(id => {
  const known = KNOWN.find(k => k.id === id.replace(/-.*/, ''));
  return { id, label: LABEL(id), style: style || known?.style || KNOWN[0].style, lyrics: lyrics || known?.lyrics || KNOWN[0].lyrics };
}) : KNOWN.map(k => ({ ...k, label: LABEL(k.id) }))));
/** the one that 'auto' stands for: the newest plain version (not a variant like -wild) */
const newest = list => list.find(v => !v.id.includes('-')) || list[0];

/** a version by its id; 'auto' is the newest there is. One that was picked and is not in the list any more keeps its name */
function pick(id, list) {
  const top = newest(list), here = id !== 'auto' && list.find(v => v.id === id);
  if (here || !/^v\d+(\.\d+)?(-[a-z0-9]+)*$/.test(id)) return here || top;
  return { ...top, ...KNOWN.find(k => k.id === id.replace(/-.*/, '')), id, label: LABEL(id) };
}
export const limits = id => pick(id, get(sunoVersions));
/** the same, for components: follows the list when it changes */
export const limitsOf = derived(sunoVersions, list => id => pick(id, list));
/** what to choose from: 'auto', all the versions, and the chosen one also when Suno has it no more */
export const versionsFor = derived(sunoVersions, list => chosen => {
  const own = pick(chosen, list);
  return [{ ...newest(list), id: 'auto' }, ...list, ...(list.some(v => v.id === own.id) ? [] : [own])];
});

export const SUNO_CREATE_URL = 'https://suno.com/create';

/** 'ok' | 'warn' | 'over' */
export function levelFor(len, limit) {
  if (len > limit) return 'over';
  if (len > limit * 0.85) return 'warn';
  return 'ok';
}

/**
 * Is this line only tags — "[Verse 2: soft]", "[Verse 1] [male vocal]", "[Chorus] (x2)", "[פזמון] (פעמיים)"?
 * "[whispered] some words" is a lyric line.
 */
export const isTagLine = l => /^\s*(\[[^\]\n]+\]\s*)+(\(?\s*([x×]\s*\d+|\d+\s*[x×])\s*\)?|\([^)\n]*(פעמי|repeat|twice)[^)\n]*\))?\s*$/i.test(l);
/** does the section's text open with a tag line of its own? */
export const ownHeader = text => isTagLine(text.split('\n', 1)[0]);

/** Builds the lyrics text exactly as it should be pasted into Suno. */
export function buildLyrics(song) {
  return song.sections.map(sec => {
    const text = (sec.text || '').trim();
    if (ownHeader(text)) return text;
    return `[${sec.name}]\n${text}`;
  }).join('\n\n').trim();
}
