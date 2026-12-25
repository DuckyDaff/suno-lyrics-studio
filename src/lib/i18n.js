import { derived } from 'svelte/store';
import { settings } from './settings.js';
import he from './i18n/he.js';
import en from './i18n/en.js';

const dicts = { he, en };

/** the new design has words on its buttons, not pictures */
const PICTURE = /^[\p{Extended_Pictographic}\uFE0F\u200D]+\s*/u;

export const lang = derived(settings, s => (dicts[s.lang] ? s.lang : 'he'));
/** 'new' (the four stages) | 'classic' */
export const design = derived(settings, s => (s.design === 'classic' ? 'classic' : 'new'));
export const dir  = derived(lang, l => (l === 'he' ? 'rtl' : 'ltr'));

/** usage in components: $t('key') or $t('key', { n: 3 }); with n = 1 the text under key + '1' is used when there is one */
export const t = derived([lang, design], ([l, ds]) => (key, vars) => {
  const d = dicts[l], nx = ds === 'new' ? d.next : null;
  let s = (vars?.n === 1 && (nx?.[key + '1'] || (!nx?.[key] && d[key + '1']))) || (nx?.[key] ?? d[key] ?? he[key] ?? key);
  if (nx) s = s.replace(PICTURE, '');
  if (vars) for (const k in vars) s = s.replaceAll(`{${k}}`, vars[k]);
  return s;
});
