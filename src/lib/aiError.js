/** What to tell the user when Claude did not answer: the real reason when it is known ("try again" does not help a bad key). */
import { get } from 'svelte/store';
import { t } from './i18n.js';

const text = code => { const k = 'aiErr_' + code, s = get(t)(k); return s !== k ? s : ''; };
export const errMsg = code => text(code) || text('api_error');
/** a step that failed inside a longer job: what it means for the text, and why */
export const failMsg = (key, e) => get(t)(key) + (e?.code !== 'api_error' && text(e?.code) ? '. ' + text(e.code) : '');
