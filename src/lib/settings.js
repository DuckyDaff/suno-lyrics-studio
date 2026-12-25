import { persisted } from './persist.js';

export const settings = persisted('melodraft_v2_settings', {
  design: 'new',        // new | classic (the design before the four stages)
  theme: 'dark',        // dark | light | system
  lang: 'he',           // he | en
  sunoVersion: 'v6',    // see suno.js
  v6Default: false,     // one-time bump of an older stored default to v6
  aiModel: 'fast',      // fast | quality
  editorW: 440,         // desktop editor panel width (px)
  editorCollapsed: true, // desktop editor panel starts collapsed
  leftCollapsed: true,   // desktop library / studio panel starts as a thin strip
  bookmarkletSeen: false, // shown the Suno bookmarklet setup once
  producerTag: "It's a Denver Production", // signature ad-lib in every intro
  producerTagOn: true,
  producerTags: ["It's a Denver Production"],   // saved signatures to pick from
  autoNikud: true,
  autoSunoFix: true,    // after writing Hebrew lyrics, run the "prepare for Suno" pass
  comfyUrl: 'http://127.0.0.1:8188', comfyEngine: 'sdxl', comfyModels: {}, comfySize: null, comfyCustom: null,
  artistId: '',         // active artist ("hat") — '' = none
  kidName: 'גאלה',     // Gala mode: the child's name     // vocalize Hebrew AI output automatically
}, {
  // carry over v1 preferences
  migrate: () => ({
    theme: localStorage.getItem('melodraft_theme') || 'dark',
    lang: localStorage.getItem('melodraft_lang') || 'he',
    sunoVersion: localStorage.getItem('melodraft_suno_ver') || 'v6',
  }),
});

// existing users: move the default once to v6 (they can still pick an older model)
settings.update(s => s.v6Default ? s : { ...s, sunoVersion: 'v6', v6Default: true });

export function setSetting(key, value) {
  settings.update(s => ({ ...s, [key]: value }));
}
