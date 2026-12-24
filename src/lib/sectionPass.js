/**
 * Whole-song passes ("prepare for Suno", fresh words) take a while, and the user may keep writing
 * meanwhile. The result is written section by section: a section edited in the meantime stays as the
 * user left it, ids and text direction are kept, and undoing a pass touches only what the pass wrote.
 */
import { get, writable } from 'svelte/store';
import { song, actions } from './song.js';
import { buildLyrics, isTagLine as isTag, ownHeader } from './suno.js';
import { parseLyrics } from './lyricsParse.js';
import { keepVersion } from './songs.js';

/**
 * What is working on the sections now: '' | 'fix' | 'syn' (a pass) | 'arr' (arrange) | 'voice' | 'all' (nikud and
 * the like for the whole song). One at a time: they would skip or undo each other's sections.
 */
export const passBusy = writable('');
/** the passes that were written into songs, oldest first: { kind: 'fix' | 'syn', songId, rec, changes } */
export const passes = writable([]);
/** the last fresh-words pass that was taken back, and can be put again: the same shape | null */
export const undone = writable(null);
export function addPass(p) { passes.update(l => [...l, p].slice(-30)); if (p.kind === 'syn') undone.set(null); }

const own = s => ownHeader((s.text || '').trim());      // the section carries its own [tag] line
const sung = t => String(t || '').split('\n').filter(l => l.trim() && !isTag(l)).length;
const tidy = t => String(t || '').replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();

/** the song as it is now, to compare with when the pass returns */
export function takeSnap() {
  const s = get(song);
  return { songId: s.id, lyrics: buildLyrics(s), secs: s.sections.map(x => ({ ...x })) };
}

/** cut the pass result back into the sections of the snapshot: [{ id, was, text }], or null when the tags do not line up */
export function mapToSections(snap, result) {
  const lines = String(result || '').replace(/\r/g, '').split('\n');
  const starts = lines.flatMap((l, i) => (isTag(l) ? [i] : []));
  if (!starts.length || lines.slice(0, starts[0]).some(l => l.trim())) return null;
  const out = [];
  let k = 0;
  for (const x of snap.secs) {
    const body = (x.text || '').trim();
    const block = (own(x) ? body : `[${x.name}]\n${body}`).split('\n');
    if (!isTag(block[0])) return null;
    const n = block.filter(isTag).length;
    if (k + n > starts.length) return byHeaders(snap, lines, starts);
    const cut = lines.slice(starts[k], starts[k + n] ?? lines.length);
    const text = (own(x) ? cut : cut.slice(1)).join('\n').replace(/^\s*\n/, '').replace(/\s+$/, '');
    out.push({ id: x.id, was: x.text || '', text: tidy(text) === tidy(x.text) ? x.text || '' : text });
    k += n;
  }
  return k === starts.length ? out : byHeaders(snap, lines, starts);
}
/** the same when tags were added or split inside a section: cut only at the sections' own headers, in their order */
function byHeaders(snap, lines, starts) {
  const norm = l => l.trim().toLowerCase(), at = [];
  for (const x of snap.secs) {
    const head = norm(own(x) ? x.text.trim().split('\n')[0] : `[${x.name}]`);
    const i = starts.find(n => n > (at.at(-1) ?? -1) && norm(lines[n]) === head);
    if (i == null) return null;
    at.push(i);
  }
  if (at[0] !== starts[0]) return null;
  return snap.secs.map((x, n) => {
    const text = lines.slice(at[n] + (own(x) ? 0 : 1), at[n + 1] ?? lines.length).join('\n').replace(/^\s*\n/, '').replace(/\s+$/, '');
    return { id: x.id, was: x.text || '', text: tidy(text) === tidy(x.text) ? x.text || '' : text };
  });
}

const sameSecs = (a, b) => a.length === b.length && a.every((x, i) => x.id === b[i].id && x.name === b[i].name && (x.text || '') === (b[i].text || ''));
const names = ids => { const s = get(song).sections; return ids.map(id => s.find(x => x.id === id)?.name).filter(Boolean); };

/**
 * Write a pass result into the song. Returns { rec, kept, short } — rec undoes it (undoPass), kept = names of the
 * sections left as the user edited them, short = sections the answer came back without. Throws code 'gone' when another song is open now, 'changed' when
 * the result cannot be matched to a song that was edited meanwhile, 'bad' when it has no sections.
 */
export function applyPass(snap, result) {
  const cur = get(song);
  if (cur.id !== snap.songId) throw Object.assign(new Error('gone'), { code: 'gone' });
  const items = mapToSections(snap, result);
  if (items) {
    // the model may return a repeated chorus as a bare tag: take the answer of its twin, or keep the words
    const whole = it => sung(it.text) >= sung(it.was) / 2;
    const short = [];
    for (const it of items.filter(x => !whole(x))) {
      const twin = items.find(o => tidy(o.was) === tidy(it.was) && whole(o));
      if (twin) it.text = twin.text; else { it.text = it.was; short.push(it.id); }
    }
    const todo = items.filter(it => it.text !== it.was);
    const r = actions.putTexts(todo);
    if (todo.length && !r.done.length) throw Object.assign(new Error('changed'), { code: 'changed' });      // nothing could be written
    return { rec: { songId: snap.songId, items: todo.filter(it => r.done.includes(it.id)) }, kept: names(r.skipped), short: names(short) };
  }
  const secs = parseLyrics(result);
  if (!secs.length) throw Object.assign(new Error('bad'), { code: 'bad' });
  if (!sameSecs(cur.sections, snap.secs)) throw Object.assign(new Error('changed'), { code: 'changed' });
  actions.replaceAll(secs, null);
  return { rec: { songId: snap.songId, before: snap.secs, after: get(song).sections.map(x => ({ ...x })) }, kept: [], short: [] };
}

/**
 * Take a pass back (or, with redo, put it again). Sections edited since stay as they are: names lists them,
 * rest is the record that can still undo them later (null when everything went back), wrote = something changed.
 */
function undoPass(rec, redo = false) {
  if (!rec || get(song).id !== rec.songId) return { names: [], rest: null, wrote: false };
  if (rec.items) {
    const r = actions.putTexts(rec.items.map(it => (redo ? it : { id: it.id, was: it.text, text: it.was })));
    const left = rec.items.filter(it => r.skipped.includes(it.id) && get(song).sections.some(x => x.id === it.id));
    return { names: names(left.map(it => it.id)), rest: left.length ? { ...rec, items: left } : null, wrote: r.done.length > 0 };
  }
  const [from, to] = redo ? [rec.before, rec.after] : [rec.after, rec.before];
  const cur = get(song).sections;
  if (sameSecs(cur, to)) return { names: [], rest: null, wrote: false };
  // this pass changed the parts of the song itself, so it goes back as a whole; later edits are kept as a version
  const edited = !sameSecs(cur, from);
  if (edited && redo) return { names: cur.map(x => x.name), rest: rec, wrote: false };
  if (edited) keepVersion();
  actions.setSections(to);
  return { names: [], rest: null, wrote: true, whole: edited };
}

/**
 * Take back the last pass of this kind in the open song. Passes that were put on top of it go first, or the
 * sections both changed could not go back. A section edited since stays as it is, with its record, so it can
 * still go back later. Returns { names of those sections, pass: the one taken back, whole: the song went back as a
 * whole and what was edited since is in the versions } (null when there is none).
 */
export function takeBack(kind) {
  const id = get(song).id, all = get(passes), mine = all.filter(p => p.songId === id);
  const i = mine.map(p => p.kind).lastIndexOf(kind);
  if (i < 0) return null;
  const left = new Set(), rest = [];
  let whole = false;
  for (const p of mine.slice(i).reverse()) {
    const r = undoPass(p.rec);
    r.names.forEach(n => left.add(n));
    whole ||= !!r.whole;
    if (r.rest) rest.unshift({ ...p, rec: r.rest });
  }
  const pass = mine[i];
  // fresh words taken back can be put again: the button for that covers the sections that stayed
  if (kind === 'syn') { undone.set(pass); if (rest[0]?.kind === 'syn' && rest[0].at === pass.at) rest.shift(); }
  passes.set([...all.filter(p => p.songId !== id), ...mine.slice(0, i), ...rest]);
  return { names: [...left], pass, whole };
}

/** can these fresh words be put again? Only while a section still has the words they replaced */
export const canPutAgain = (p, s) => !!p && p.songId === s.id && (p.rec.items
  ? p.rec.items.some(it => (s.sections.find(x => x.id === it.id)?.text || '') === it.was) : sameSecs(s.sections, p.rec.before));

/** put the fresh words that were taken back again. Returns { names of the sections that are different by now, pass } */
export function putAgain() {
  const p = get(undone);
  if (!p) return null;
  const r = undoPass(p.rec, true), cur = get(song).sections;
  const rec = p.rec.items ? { ...p.rec, items: p.rec.items.filter(it => (cur.find(x => x.id === it.id)?.text || '') === it.text) } : p.rec;
  const pass = { ...p, rec, at: Date.now() };
  addPass(pass);
  return { names: r.names, pass };
}
