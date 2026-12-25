/** The song as a row of coloured blocks: one block for every section, as wide as its bars. */
import { sectionColor } from './sections.js';

const HE = {
  'intro': 'פתיחה', 'verse': 'בית', 'rap verse': 'בית ראפ', 'chorus': 'פזמון', 'final chorus': 'פזמון אחרון', 'post-chorus': 'אחרי הפזמון',
  'pre-chorus': 'לפני הפזמון', 'refrain': 'רפריין', 'hook': 'הוק', 'bridge': 'גשר', 'break': 'ברייק', 'breakdown': 'ברייקדאון', 'drop': 'דרופ',
  'build': 'בילד', 'build up': 'בילד', 'interlude': 'מעבר', 'instrumental': 'נגינה', 'solo': 'סולו', 'guitar solo': 'סולו גיטרה', 'outro': 'סיום', 'end': 'סוף', 'coda': 'סיום', 'spoken': 'דיבור',
};
const norm = s => s.toLowerCase().replace(/[-\s]+/g, ' ').trim().replace(/^(pre|post) chorus/, '$1-chorus');

/** "Verse 2: soft" → "בית 2"; a name we have no word for stays as it is */
export function sectionLabel(name, lang = 'he') {
  const base = String(name || '').split(':')[0].trim();
  if (lang !== 'he') return base;
  const [, word, num] = base.match(/^(.*?)\s*((?:(?<=\s)[x×]\s*)?\d+)?$/i);
  const he = HE[norm(word)];
  return he ? he + (num ? ' ' + num : '') : base;
}

const MUSIC = /^(intro|outro|drop|break|breakdown|build|interlude|instrumental|solo|coda|end)\b|solo$/i;
/** is this a part without singing? */
export const isMusic = (name, text = '') => /instrumental|no vocals/i.test(name) || (!text.trim() && MUSIC.test(name.trim()));

/** [{ id, name, label, bars, size, color, music, empty }] — bars: only when the section's tag says how many */
export function blocksOf(sections, lang = 'he') {
  return (sections || []).map((s, i) => {
    const name = s.name || '', text = s.text || '';
    const bars = parseInt((name.match(/(\d+)\s*bars?/i) || [])[1], 10) || 0;
    const lines = text.split('\n').filter(l => l.trim() && !/^\s*\[/.test(l)).length;
    return {
      id: s.id ?? 'n' + i, name, label: sectionLabel(name, lang), bars, lines, size: Math.min(32, bars || Math.max(4, lines)),
      color: sectionColor(name), music: isMusic(name, text), empty: !text.trim(),
    };
  });
}
