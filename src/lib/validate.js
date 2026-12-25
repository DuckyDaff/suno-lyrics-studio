/**
 * Export validator — checks a song before it goes to Suno.
 * Returns { issues: [{ level: 'err' | 'warn', code, section?, detail? }], errs, warns, status } —
 * status: 'ok' | 'warn' | 'over' (errors) | 'empty' (no words yet).
 */
import { buildLyrics } from './suno.js';
import { syllables, rhythmProfile } from './sunoFix.js';
import { LIB } from './data/library.js';

const KNOWN = /^(intro|outro|verse|instrumental( [a-z]+)?|[a-z]+ solo|final [a-z]+|guitar riff|vocal drone|pre[- ]?chorus|chorus|final chorus|power chorus|refrain|hook|bridge|break|breakdown|build[- ]?up|drop|interlude|instrumental|solo|guitar solo|piano solo|sax solo|end|ending|coda|rap verse|rap|spoken|spoken word|recitative|aria|mawwal|taksim|section \d+|climax|release|fade out|fade in|part \d+|movement \d+|vocal|vocals|backing vocals|ad[- ]?libs?|chant|acapella|a cappella|silence|scat|whisper|scream|male vocal|female vocal|duet|choir|beat switch|skit|tag|turnaround|vamp|lift|post[- ]?chorus|hymn|verse \d+|chorus \d+|hook \d+|big finish|key change|half[- ]?time|double[- ]?time)$/i;

/* every tag our own library offers is fine: "[BPM: 80]", "[Falsetto]", "Inst. Intro" */
const OURS = new Set();
for (const group of [...LIB.tags, ...LIB.lyrics])
  for (const item of group.items) {
    const m = item.match(/^\[(.+)\]$/) || (group.name === 'Structure' && [0, item]);
    if (m) { const x = m[1].toLowerCase(); OURS.add(x).add(x.split(':')[0].trim()); }
  }
/** a tag (or section name) Suno is known to read as an instruction */
function known(tag) {
  const full = tag.trim().toLowerCase(), base = full.split(':')[0].trim();
  return !base || KNOWN.test(base) || OURS.has(full) || OURS.has(base) || OURS.has(base.replace(/\s+\d+$/, ''));
}

const MAX_LINE = 110;   // characters: only for lines whose syllables cannot be counted (e.g. Japanese)

export function validateSong(song, lim) {
  const issues = [];
  const push = (level, code, extra = {}) => issues.push({ level, code, ...extra });

  const secs = song.sections || [];
  const lyrics = buildLyrics(song);
  const style = (song.style || '').trim();
  const anyText = secs.some(s => (s.text || '').trim());
  if (anyText && !style) push('warn', 'noStyle');
  if (lim) {
    if (lyrics.length > lim.lyrics) push('err', 'lyricsOver', { detail: `${lyrics.length} / ${lim.lyrics}` });
    if (style.length > lim.style) push('err', 'styleOver', { detail: `${style.length} / ${lim.style}` });
  }
  if (/\[[^\]]*\]/.test(style)) push('warn', 'styleHasTags');

  const seen = new Map();
  let hasChorus = false;
  const INSTR = /instrumental|solo|break|interlude|intro|outro|drop|build|end|coda|silence|taksim|mawwal/i;
  // a song that was not written yet has nothing wrong with it
  for (const s of anyText ? secs : []) {
    const text = (s.text || '').replace(/\r/g, '');
    const name = String(s.name || '').trim();
    const base = name.split(':')[0].trim();
    if (/chorus|hook|refrain/i.test(base)) hasChorus = true;
    if (!known(name)) push('warn', 'unknownTag', { id: s.id, section: name });
    if (!text.trim()) { if (anyText && !INSTR.test(base)) push('warn', 'emptySection', { id: s.id, section: name || '?' }); continue; }

    // tags that appear inside the section body
    for (const m of text.matchAll(/^\s*\[([^\]]{1,60})\]\s*$/gm)) {
      const b = m[1].split(':')[0].trim();
      if (/chorus|hook|refrain/i.test(b)) hasChorus = true;
      if (!known(m[1])) push('warn', 'unknownTag', { id: s.id, section: m[1] });
    }
    // unbalanced brackets
    const open = (text.match(/\[/g) || []).length, close = (text.match(/\]/g) || []).length;
    if (open !== close) push('err', 'brackets', { id: s.id, section: name });
    const po = (text.match(/\(/g) || []).length, pc = (text.match(/\)/g) || []).length;
    if (po !== pc) push('warn', 'parens', { id: s.id, section: name });
    // lines over the breath limit (the same count as in "prepare for Suno")
    const long = rhythmProfile(buildLyrics({ sections: [s] })).reduce((n, p) => n + p.long.filter(Boolean).length, 0)
      + text.split('\n').filter(l => l.trim().length > MAX_LINE && !syllables(l)).length;
    if (long) push('warn', long === 1 ? 'longLine' : 'longLines', { id: s.id, section: name, detail: String(long) });
    // very long section (Suno tends to cut)
    const lines = text.split('\n').filter(l => l.trim() && !/^\s*\[/.test(l)).length;
    if (lines > 24) push('warn', 'longSection', { id: s.id, section: name, detail: String(lines) });
    // duplicate section names
    const k = name.toLowerCase();
    if (seen.has(k) && !/chorus|hook|refrain|instrumental|break|interlude/i.test(base)) push('warn', 'dupName', { id: s.id, section: name });
    seen.set(k, 1);
  }
  if (anyText && secs.length >= 3 && !hasChorus) push('warn', 'noChorus');

  // dedupe identical issues
  const key = i => `${i.level}|${i.code}|${i.section || ''}|${i.detail || ''}`;
  const uniq = [...new Map(issues.map(i => [key(i), i])).values()];
  const errs = uniq.filter(i => i.level === 'err').length;
  return { issues: uniq, errs, warns: uniq.length - errs, status: errs ? 'over' : uniq.length ? 'warn' : anyText ? 'ok' : 'empty' };
}
