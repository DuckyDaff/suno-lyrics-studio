import { persisted } from './persist.js';

export const settings = persisted('melodraft_v2_settings', {
  design: 'new',        // new | classic (the design before the four stages)
  theme: 'dark',        // dark | light | system
  lang: 'he',           // he | en
  sunoVersion: 'auto',  // 'auto' (the newest) or a version, see suno.js
  v6Default: false,     // (older) one-time bump of a stored default to v6
  autoVersion: false,   // one-time move from the default of then to 'auto'
  aiModel: 'fast',      // fast | quality
  editorW: 440,         // desktop editor panel width (px)
  editorCollapsed: true, // desktop editor panel starts collapsed
  leftCollapsed: true,   // desktop library / studio panel starts as a thin strip
  bookmarkletSeen: false, // shown the Suno bookmarklet setup once
  producerTag: "It's a Denver Production", // signature ad-lib in every intro
  producerTagOn: true,
  producerTags: ["It's a Denver Production"],   // saved signatures to pick from
  autoNikud: true,
  sunoNikud: true,      // nikud is written the way Suno reads best (see hebrew/sunoSpell.js), not by the textbook
  autoSunoFix: true,    // after writing Hebrew lyrics, run the "prepare for Suno" pass
  comfyUrl: 'http://127.0.0.1:8188', comfyEngine: 'sdxl', comfyModels: {}, comfySize: null, comfyCustom: null,
  deskUrl: '',          // the mastering desk on the user's computer, see desk.js
  artistId: '',         // active artist ("hat") — '' = none
  kidName: 'גאלה',     // Gala mode: the child's name     // vocalize Hebrew AI output automatically
}, {
  // carry over v1 preferences
  migrate: () => ({
    theme: localStorage.getItem('melodraft_theme') || 'dark',
    lang: localStorage.getItem('melodraft_lang') || 'he',
  }),
});

// existing users: move once from the default (v6) to the newest there is; an older version that was picked by hand stays
settings.update(s => s.autoVersion ? s : { ...s, sunoVersion: !s.v6Default || s.sunoVersion === 'v6' ? 'auto' : s.sunoVersion, v6Default: true, autoVersion: true });

export function setSetting(key, value) {
  settings.update(s => ({ ...s, [key]: value }));
}
