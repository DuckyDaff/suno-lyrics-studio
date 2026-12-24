/** Suno model versions and their character limits. */
export const SUNO_VERSIONS = [
  { id: 'v6',   label: 'Suno v6',   style: 1000, lyrics: 5000 },
  { id: 'v5.5', label: 'Suno v5.5', style: 1000, lyrics: 5000 },
  { id: 'v5',   label: 'Suno v5',   style: 1000, lyrics: 5000 },
  { id: 'v4.5', label: 'Suno v4.5', style: 1000, lyrics: 5000 },
  { id: 'v4',   label: 'Suno v4',   style: 200,  lyrics: 3000 },
  { id: 'v3.5', label: 'Suno v3.5', style: 120,  lyrics: 3000 },
];

export const SUNO_CREATE_URL = 'https://suno.com/create';

export function limits(versionId) {
  return SUNO_VERSIONS.find(v => v.id === versionId) || SUNO_VERSIONS[0];
}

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
