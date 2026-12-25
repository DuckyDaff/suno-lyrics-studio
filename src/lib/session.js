/**
 * What happens around the song when another one is opened: the Create form, its result and the active
 * artist belong to a song, so they change together with it. Words that were written and not put in the
 * editor are never dropped: they wait with the song they were written for.
 */
import { get } from 'svelte/store';
import { song, blankSong } from './song.js';
import { songs, goneElsewhere } from './songs.js';
import { settings, setSetting } from './settings.js';
import { artists } from './artists.js';
import { genState, genRun, genOf, setGen, setGenOf, switchGen, dropGen, dropDraft, isPending, writingFor, leftSong, stashedIds } from './genState.js';
import { coverState, coverStep, setCover } from './coverState.js';
import { parseLyrics, parseWild } from './lyricsParse.js';
import { autoTitle } from './launch.js';
import { FORMS } from './data/forms.js';
import { saidIn } from './hebrew/say.js';
import { uid } from './persist.js';
import { t } from './i18n.js';
import { toast } from './toast.js';

let last = get(song);
let carry = false;
/** the user is about to press "new song": an idea or lyrics that are not in a song yet move along */
export function carryToNewSong() { carry = true; }
/** the new song about to open brings its own idea (Gala's): what is in the form now stays apart from it */
export function keepFormApart() { carry = 'apart'; }

const inLibrary = id => get(songs).find(x => x.id === id);
const nameOf = s => (s?.title || '').trim() || get(t)('untitled');

/** the words in it that are written the other way for Suno go with the song (songTools.js does it for the open one) */
function noteSaid(entry) { const said = saidIn(entry.sections.map(x => x.text).join('\n')); if (said.length) entry.said = said; }
/** lyrics written for a song that is not open: make sure they can be reached, and say where they are */
export function settleLeft(songId) {
  const g = genOf(songId), tr = get(t);
  if (!g || !isPending(g)) return;
  const known = inLibrary(songId);
  if (known && !known.deleted) return toast(tr('genWaits', { t: nameOf(known) }), '', 5000);
  if (known && !goneElsewhere.has(songId)) return;         // the user deleted it, with everything in it
  // left before it had any content: it becomes a real song now. Deleted on another device meanwhile: a new song
  const from = known ? blankSong() : leftSong(songId) || { ...blankSong(), id: songId };
  const w = g.outMode === 'wild' ? parseWild(g.output) : null;
  const sections = parseLyrics(w ? w.lyrics : g.output).map(x => ({ id: uid(), name: x.name, text: x.text || '', dir: 'rtl' }));
  if (!sections.length) return;
  const now = Date.now();
  const entry = { ...from, sections, style: w?.style || from.style, updatedAt: now, createdAt: now, versions: [], deleted: false };
  noteSaid(entry);
  entry.title = w?.title || autoTitle(entry);
  songs.update(l => [...l, entry]);
  setGenOf(songId, { applied: true });
  dropDraft(songId);
  toast(tr('genSaved', { t: nameOf(entry) }), 'success', 5000);
}

/** a cover that is ready, and not saved, for a song that is not open: say where it waits, or save it when nobody can go back there */
export function settleCover(songId, left = null) {
  const c = get(coverState), tr = get(t);
  if (c.forSong !== songId || get(song).id === songId || get(coverStep) || c.outMode !== 'cover' || c.applied || !(c.output || '').trim()) return;
  const known = inLibrary(songId);
  if (known && !known.deleted) { if (!left) toast(tr('cvWaits', { t: nameOf(known) }), '', 5000); return; }
  if (known) return;                                       // the user deleted it, with everything in it
  const w = parseWild(c.output), sections = parseLyrics(w.lyrics).map(x => ({ id: uid(), name: x.name, text: x.text || '', dir: 'rtl' }));
  if (!sections.length) return;
  const src = c.source === 'library' ? inLibrary(c.songId) : null, title = src ? src.title || '' : c.source === 'paste' ? c.title : '';
  const now = Date.now(), base = blankSong();
  const entry = { ...base, ...(left ? { voice: left.voice, artist: left.artist } : {}), sections, style: w.style || '', updatedAt: now, createdAt: now, versions: [], deleted: false,
    ...(src || title ? { coverOf: src ? { id: src.id, title } : { title } } : {}) };
  noteSaid(entry);
  entry.title = w.title || autoTitle(entry);
  songs.update(l => [...l, entry]);
  setCover({ applied: true });
  toast(tr('cvKept', { t: nameOf(entry) }), 'success', 5000);
}

function onSwitch(from, to) {
  const moving = carry; carry = false;
  const artistId = get(settings).artistId || '';
  const orphan = inLibrary(from.id) ? null : from;
  const { carried, known, drafted } = switchGen(to.id, {
    carry: moving, fresh: !inLibrary(to.id), orphan,
    // an artist picked for this song without being the song's own is remembered with its form
    artistId: orphan || artistId !== (from.artist?.id || '') ? artistId : null,
  });
  if (!carried) {
    const want = get(genState).artistId ?? to.artist?.id;
    const a = want && get(artists).find(x => x.id === want && !x.deleted);
    if ((a?.id || '') !== artistId) setSetting('artistId', a?.id || '');
    if (a && !known && !drafted && FORMS.includes(a.form)) setGen({ form: a.form });
    if (!writingFor(from.id)) settleLeft(from.id);       // lyrics still being written are settled when they end
  }
  settleCover(from.id, from);
  for (const id of stashedIds()) if (inLibrary(id)?.deleted && !(goneElsewhere.has(id) && get(genRun)?.songId === id)) dropGen(id);
}

/* the form that was on screen when the app closed */
{
  const g = get(genState);
  const lyrics = !!g.output.trim() && (g.outMode === 'song' || g.outMode === 'wild');
  // saved by a version that did not note whether a result was used: with an empty editor it was not
  if (!g.songId) setGen({ songId: last.id, ...(lyrics && !last.sections.some(x => (x.text || '').trim()) ? { applied: false } : {}) });
  else if (g.songId !== last.id) switchGen(last.id, { artistId: g.artistId });
  // lyrics that ended up with a song nobody can open (the app, or another tab of it, was closed on them)
  for (const id of stashedIds()) if (!inLibrary(id)) settleLeft(id);
}
song.subscribe(s => {
  const from = last;
  last = s;
  if (from.id !== s.id) onSwitch(from, s);
});
