/**
 * Lyrics that were just written (Create or Cover) and are not in the editor yet. Copy, the check and
 * "send to Suno" work on the editor, so before they run on words that are not the new ones the user is
 * asked which of the two to use.
 */
import { derived, get, writable } from 'svelte/store';
import { song, actions } from './song.js';
import { songs, newSong, keepVersion } from './songs.js';
import { genState, genRun, setGen, isPending } from './genState.js';
import { coverState, coverStep, setCover } from './coverState.js';
import { activeArtist, useArtist } from './artists.js';
import { recipe as getRecipe } from './coverRecipes.js';
import { parseLyrics, parseWild } from './lyricsParse.js';
import { homographs } from './ui.js';

const bodyOf = (mode, output) => (mode === 'song' ? { title: '', style: '', lyrics: output } : parseWild(output));

/** { kind: 'gen' | 'cover', writing, title, style, lyrics } | null */
export const pending = derived([song, genState, genRun, coverState, coverStep], ([s, g, run, c, step]) => {
  const list = [];
  const mine = run?.songId === s.id ? run.mode : '';
  // also before the first word: whoever presses "send" now may be waiting for these words
  if (g.songId === s.id && (mine === 'song' || mine === 'wild' || isPending(g))) list.push({ kind: 'gen', at: g.at, writing: !!mine && mine !== 'titles' && mine !== 'cover', mode: g.outMode, output: g.output });
  if (c.forSong === s.id && c.outMode === 'cover' && !c.applied && (step || (c.output || '').trim())) list.push({ kind: 'cover', at: c.at, writing: !!step, mode: 'cover', output: c.output });
  if (!list.length) return null;
  const p = list.sort((a, b) => b.at - a.at)[0];
  return { kind: p.kind, writing: p.writing, ...bodyOf(p.mode, p.output) };
});

const artistExtra = () => { const a = get(activeArtist); return a ? { artist: a } : {}; };

/** Create result → editor. Replacing keeps the words that were there as a version. Returns the number of sections */
export function insertGen({ append = false } = {}) {
  const g = get(genState);
  const w = bodyOf(g.outMode === 'wild' ? 'wild' : 'song', g.output);
  const secs = parseLyrics(w.lyrics);
  if (!secs.length) return 0;
  const extra = { title: w.title, ...artistExtra() };
  if (append) actions.appendAll(secs, extra);
  else { keepVersion(); actions.replaceAll(secs, w.style || null, extra); homographs.set(new Map()); }
  setGen({ applied: true });
  return secs.length;
}

/** Cover result → a new song (the original is not touched), or over the open song. Returns the number of sections */
export function insertCover({ replace = false } = {}) {
  const c = get(coverState), w = parseWild(c.output);
  const secs = parseLyrics(w.lyrics);
  if (!secs.length) return 0;
  setCover({ applied: true });              // (first: opening the new song looks for covers that wait)
  if (replace) {
    keepVersion();
    actions.replaceAll(secs, w.style || null, { title: w.title });
  } else {
    const src = c.source === 'library' ? get(songs).find(x => x.id === c.songId && !x.deleted) : null;
    const srcTitle = src ? src.title || '' : c.source === 'paste' ? c.title : '';
    const voice = get(song).voice || '', artist = get(activeArtist);
    newSong();
    if (voice) actions.setVoice(voice);
    if (artist) useArtist(artist.id);         // the cover was written under this artist
    actions.replaceAll(secs, w.style || null, { title: w.title || (srcTitle ? `${srcTitle} (${getRecipe(c.recipe).he})` : ''), ...(artist ? { artist } : {}) });
    if (src || srcTitle) song.update(s => ({ ...s, coverOf: src ? { id: src.id, title: src.title } : { title: srcTitle } }));
  }
  homographs.set(new Map());
  return secs.length;
}

export function insertPending() { const p = get(pending); return !p ? 0 : p.kind === 'gen' ? insertGen() : insertCover(); }
/** the user chose the words in the editor: do not ask again about this result */
export function dismissPending() { const p = get(pending); if (p) p.kind === 'gen' ? setGen({ applied: true }) : setCover({ applied: true }); }

/** the open question: { kind: 'launch' | 'copy', go, what } | null (shown by PendingModal) */
export const pendingAsk = writable(null);

/**
 * Run go() on the words the user means. No new words: right away. Nothing in the editor that the new words
 * would replace: they go in first. Otherwise ask. what: 'style' matters only when the new result has a Style of its own.
 */
export function withFreshWords(kind, go, what = 'lyrics') {
  const p = get(pending), s = get(song);
  if (!p || (what === 'style' && (!p.style || p.style.trim() === s.style.trim()))) return go();
  const hasWords = s.sections.some(x => (x.text || '').trim());
  if (!p.writing && what !== 'style' && !hasWords && !(p.style && s.style.trim())) { insertPending(); return go(); }
  pendingAsk.set({ kind, go, what });
}
