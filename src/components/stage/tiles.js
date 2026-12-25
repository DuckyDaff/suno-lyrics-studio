/** The four things Suno asks for, in the order they are pasted, and which of them were copied. */
import { get, writable } from 'svelte/store';
import { copy, textOf } from '../../lib/send.js';

export const TILES = [['lyrics', 'stWords'], ['style', 'style'], ['exclude', 'suExclude'], ['title', 'suTitle']];
/** kind → the text that was copied (it counts until that text changes) */
export const copied = writable({});
export const copyTile = kind => copy(kind, text => copied.update(c => ({ ...c, [kind]: text })));
/** the next one to copy: the first that has a text and was not copied yet */
export function nextTile() { const c = get(copied); return TILES.find(([k]) => { const x = textOf(k); return x && c[k] !== x; }) || null; }
