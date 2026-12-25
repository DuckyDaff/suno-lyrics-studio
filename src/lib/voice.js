/**
 * "Who sings to whom" is a song-level setting (song.voice). Changing it re-vocalizes only the
 * gendered words everywhere the song's text lives: the editor, the Create result and the Cover result.
 */
import { get } from 'svelte/store';
import { song, actions } from './song.js';
import { genState, setGen } from './genState.js';
import { coverState, setCover } from './coverState.js';
import { passBusy } from './sectionPass.js';
import { regenderLyrics, HEBREW_RE } from './hebrew/nikud.js';

/** set the voice and fix gendered nikud; resolves to the number of words changed (or -1 on failure) */
export async function applyVoice(v) {
  if ((get(song).voice || '') === (v || '')) return 0;
  actions.setVoice(v);
  if (!v) return 0;
  passBusy.set('voice');          // nothing else writes into the sections meanwhile
  const songId = get(song).id, items = [], whole = get(song).sections.map(x => x.text || '').join('\n');
  let n = 0;
  try {
    for (const { id, text } of get(song).sections.map(x => ({ id: x.id, text: x.text || '' }))) {
      if (!HEBREW_RE.test(text)) continue;
      const r = await regenderLyrics(text, v, whole);
      if (r.changed) items.push({ id, was: text, text: r.text, n: r.changed });
    }
    if (get(song).id !== songId) return 0;          // another song is open now
    const { done } = actions.putTexts(items);       // a section edited meanwhile stays as it is
    n = items.filter(it => done.includes(it.id)).reduce((a, it) => a + it.n, 0);
    const g = get(genState);
    if (g.output && (g.outMode === 'song' || g.outMode === 'wild') && HEBREW_RE.test(g.output)) {
      const r = await regenderLyrics(g.output, v);
      if (r.changed && get(genState).output === g.output) { setGen({ output: r.text }); n += r.changed; }
    }
    const c = get(coverState);
    if (c.output && c.outMode === 'cover' && HEBREW_RE.test(c.output)) {
      const r = await regenderLyrics(c.output, v);
      if (r.changed && get(coverState).output === c.output) { setCover({ output: r.text }); n += r.changed; }
    }
    return n;
  } catch { return -1; }
  finally { passBusy.set(''); }
}
