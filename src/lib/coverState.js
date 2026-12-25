import { writable } from 'svelte/store';
import { persisted } from './persist.js';
import { results } from './results.js';

/** Cover tab state (survives tab switches and reloads) */
/** a fresh Cover form (used at start and by the reset button) */
export const coverDefaults = () => ({
  source: 'library',      // library | paste | idea
  songId: '',             // library song id
  secondId: '',           // mashup partner
  title: '',              // pasted title
  lyrics: '',             // pasted lyrics
  idea: '',               // idea-only source
  recipe: 'genre',
  targetFamily: '',       // genre family id (genres.js) for the genre flip
  targetText: '',         // free-text target style
  touch: 'adapt',
  language: 'Hebrew',
  topic: '',              // parody topic
  notes: '',
  output: '',
  outMode: '',            // 'cover'
  fix: null,              // last "prepare for Suno" pass: { before, changes }
  applied: true,          // false = this cover was not put in a song yet
  at: 0, forSong: '',     // when it was asked for, and the song that was open then
  prev: null,             // the cover before this one (results.js)
  dirs: '',               // the 6 directions: apart from the cover, so they never replace it
});

export const { resultOf, aside, bringBack, swap } = results(['output', 'outMode', 'fix', 'applied', 'forSong', 'at']);
export const coverState = persisted('melodraft_v2_cover', coverDefaults());
// an older version kept the directions in the place of the cover
coverState.update(s => (s.outMode === 'ideas' ? { ...s, dirs: s.output, output: '', outMode: '' }
  // the app was closed before a rewrite had any words: the cover before it comes back
  : { ...s, ...(bringBack(s) || {}) }));
/** '' | 'write' | 'fix' | 'nikud' — what the Cover tab is doing now */
export const coverStep = writable('');
/** why the last cover was not written ('' when it was) */
export const coverErr = writable('');
/** abort controller of the cover being written (survives tab switches) */
export const coverAbort = { current: null };

/** back to an empty Cover form. The result can still be brought back (↩) */
export function resetCover() { coverState.update(s => ({ ...coverDefaults(), prev: (s.output || '').trim() ? resultOf(s) : s.prev })); }
export function setCover(patch) { coverState.update(s => ({ ...s, ...patch })); }
