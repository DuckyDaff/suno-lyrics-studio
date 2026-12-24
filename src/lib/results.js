/**
 * The result of a form (Create or Cover) and the one before it. While a new result is being written the
 * one before is kept in `prev`, together with the one that was in `prev` until then (`older`): when nothing
 * new gets written, both are back where they were.
 */
export function results(keys) {
  const resultOf = x => Object.fromEntries(keys.map(k => [k, x[k]]));
  const has = s => !!(s.output || '').trim();
  return {
    resultOf,
    /** patch for the start of a run: the result on screen moves to prev */
    aside: s => (has(s) ? { prev: { ...resultOf(s), older: s.prev ? resultOf(s.prev) : null } } : {}),
    /** patch for a run that wrote nothing: everything back (null when no result was put aside) */
    bringBack: s => (!has(s) && s.outMode && s.prev && 'older' in s.prev ? { ...resultOf(s.prev), prev: s.prev.older } : null),
    /** patch for ↩: the result before this one, and this one takes its place */
    swap: s => (s.prev ? { ...resultOf(s.prev), prev: has(s) ? resultOf(s) : null } : null),
  };
}
