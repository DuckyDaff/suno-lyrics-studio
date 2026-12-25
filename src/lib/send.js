/** On the way out to Suno: the check, copying and launching. Copy and launch ask first when newer words are not in the song yet. */
import { derived, get } from 'svelte/store';
import { song } from './song.js';
import { settings, setSetting } from './settings.js';
import { limitsOf, levelFor, buildLyrics } from './suno.js';
import { validateSong } from './validate.js';
import { launchSuno, autoTitle } from './launch.js';
import { withFreshWords } from './pending.js';
import { mediaUrl, downloadBlob } from './media.js';
import { copyText } from './clipboard.js';
import { previewOpen, view } from './ui.js';
import { t } from './i18n.js';
import { toast } from './toast.js';

const tr = (key, vars) => get(t)(key, vars);

/** { lyrics, style, lim, issues, errs, warns, lyrLevel, styLevel, status: 'ok' | 'warn' | 'over' | 'empty', checked: the same without "close to the limit" } */
export const outgoing = derived([song, settings, limitsOf], ([s, set, of]) => {
  const lim = of(set.sunoVersion), lyrics = buildLyrics(s), style = s.style.trim(), check = validateSong(s, lim);
  const lyrLevel = levelFor(lyrics.length, lim.lyrics), styLevel = levelFor(style.length, lim.style), any = l => lyrLevel === l || styLevel === l;
  return { lyrics, style, lim, ...check, checked: check.status, lyrLevel, styLevel,
    status: check.status === 'over' || any('over') ? 'over' : check.status === 'warn' || any('warn') ? 'warn' : check.status };
});
/** one line about one thing the check found */
export const issueText = i => tr('v_' + i.code).replace('{s}', i.section || '').replace('{d}', i.detail || '');

/** kind: 'style' | 'lyrics' | 'all' | 'exclude' | 'title' */
export function textOf(kind) {
  const s = get(song), o = get(outgoing);
  return kind === 'style' ? o.style : kind === 'lyrics' ? o.lyrics : kind === 'exclude' ? (s.exclude || '').trim() : kind === 'title' ? autoTitle(s)
    : [o.style, o.lyrics].filter(Boolean).join('\n\n');
}
const DONE = { style: 'toastStyleCopied', lyrics: 'toastLyricsCopied', all: 'toastAllCopied', exclude: 'toastCopied', title: 'toastCopied' };
/** copy; ondone(text) is called when it is on the clipboard */
export function copy(kind, ondone) {
  const now = async () => {
    const text = textOf(kind);
    if (!text) return toast(tr('toastNothing'), 'error');
    if (!(await copyText(text))) return toast(tr('toastCopyFail'), 'error');
    toast(tr(DONE[kind]), 'success');
    ondone?.(text);
  };
  return kind === 'exclude' ? now() : withFreshWords('copy', now, kind);
}

/** open Suno with everything ready to fill in */
export function launch() {
  withFreshWords('launch', () => {
    if (!launchSuno()) return toast(tr('toastNothing'), 'error');
    if (get(settings).bookmarkletSeen) return toast(tr('launchHint'), 'success', 5000);
    toast(tr('launchFirst'), '', 6000);
    setSetting('bookmarkletSeen', true);
    previewOpen.set(false); view.set('settings');
  });
}

export async function downloadCover() {
  const s = get(song);
  try {
    const b = await (await fetch(mediaUrl(s.coverPath))).blob();
    downloadBlob(b, ((s.title || 'cover').replace(/[\\/:*?"<>|]+/g, '_')) + '-cover.png');
  } catch { toast(tr('toastCopyFail'), 'error'); }
}
