<script>
  import { song } from '../../lib/song.js';
  import { settings } from '../../lib/settings.js';
  import { limits, levelFor, buildLyrics, SUNO_CREATE_URL } from '../../lib/suno.js';
  import { t } from '../../lib/i18n.js';
  import { toast } from '../../lib/toast.js';
  import { copyText } from '../../lib/clipboard.js';
  import { previewOpen, view } from '../../lib/ui.js';
  import { launchSuno } from '../../lib/launch.js';
  import { pending, pendingAsk, withFreshWords } from '../../lib/pending.js';
  import { validateSong } from '../../lib/validate.js';
  import { setSetting } from '../../lib/settings.js';
  import Button from '../ui/Button.svelte';
  import Icon from '../ui/Icon.svelte';

  const lim = $derived(limits($settings.sunoVersion));
  const lyrics = $derived(buildLyrics($song));
  const styleLen = $derived($song.style.trim().length);
  const lyrLevel = $derived(levelFor(lyrics.length, lim.lyrics));
  const styLevel = $derived(levelFor(styleLen, lim.style));
  const check = $derived(validateSong($song, lim));
  const status = $derived(check.status === 'over' || lyrLevel === 'over' || styLevel === 'over' ? 'over' : check.status === 'warn' || lyrLevel === 'warn' || styLevel === 'warn' ? 'warn' : check.status);
  const issueTitle = $derived(check.issues.map(i => (i.level === 'err' ? '✖ ' : '⚠ ') + $t('v_' + i.code).replace('{s}', i.section || '').replace('{d}', i.detail || '')).join('\n'));

  /* words just written and not in the editor yet: ask which ones to send / copy */
  const launch = () => withFreshWords('launch', launchNow);
  const copy = kind => withFreshWords('copy', () => copyNow(kind), kind);
  function launchNow() {
    if (!launchSuno()) return toast($t('toastNothing'), 'error');
    if (!$settings.bookmarkletSeen) { toast($t('launchFirst'), '', 6000); setSetting('bookmarkletSeen', true); view.set('settings'); }
    else toast($t('launchHint'), 'success', 5000);
  }
  async function copyNow(kind) {
    const text = kind === 'style' ? $song.style.trim()
      : kind === 'lyrics' ? lyrics
      : [$song.style.trim(), lyrics].filter(Boolean).join('\n\n');
    if (!text) return toast($t('toastNothing'), 'error');
    (await copyText(text))
      ? toast($t(kind === 'style' ? 'toastStyleCopied' : kind === 'lyrics' ? 'toastLyricsCopied' : 'toastAllCopied'), 'success')
      : toast($t('toastCopyFail'), 'error');
  }
</script>

<div class="bar">
  <div class="stats">
    <span class="lbl">{$t('lyrics')}</span><span class="counter {lyrLevel === 'ok' ? '' : lyrLevel}">{lyrics.length} / {lim.lyrics}</span>
    <span class="sep">·</span>
    <span class="lbl">{$t('style')}</span><span class="counter {styLevel === 'ok' ? '' : styLevel}">{styleLen} / {lim.style}</span>
    {#if $pending}
      <button class="status warn" title={$t('pdBarTitle')} onclick={() => pendingAsk.set({ kind: '', go: null })}>
        <Icon name="alert" size={13} /> {$t($pending.writing ? 'pdBarWriting' : 'pdBar')}
      </button>
    {:else}
    <button class="status {status}" title={issueTitle} onclick={() => previewOpen.set(true)}>
      <Icon name={status === 'ok' ? 'check' : status === 'empty' ? 'pen' : 'alert'} size={13} />
      {$t(status === 'ok' ? 'statusOk' : status === 'empty' ? 'statusEmpty' : lyrLevel === 'over' || styLevel === 'over' ? 'statusOver' : check.errs ? 'statusErrs' : check.warns ? 'statusWarns' : 'statusWarn')}
      {#if check.issues.length}<span class="n">{check.issues.length}</span>{/if}
    </button>
    {/if}
  </div>
  <div class="actions">
    <span class="pv"><Button variant="ghost" icon="eye" size="sm" onclick={() => previewOpen.set(true)} title={$t('preview')}><span class="bl">{$t('preview')}</span></Button></span>
    <Button icon="copy" size="sm" onclick={() => copy('style')}>{$t('copyStyle')}</Button>
    <Button icon="copy" size="sm" onclick={() => copy('lyrics')}>{$t('copyLyrics')}</Button>
    <span class="ca"><Button variant="ghost" size="sm" onclick={() => copy('all')}>{$t('copyAll')}</Button></span>
    <Button variant="ghost" icon="external" size="sm" href={SUNO_CREATE_URL} target="_blank" title={$t('openSuno')} />
    <Button variant="suno" icon="send" size="sm" onclick={launch} title={$t('launchTitle')}>⚡ {$t('launch')}</Button>
  </div>
</div>

<style>
  .bar { height: 100%; display: flex; align-items: center; gap: 12px; padding: 0 16px; }
  .stats { display: flex; align-items: center; gap: 8px; flex: 1; min-width: 0; overflow: hidden; }
  .sep { color: var(--tx2); }
  .lbl { font-size: var(--fs-xs); color: var(--tx1); font-weight: 600; white-space: nowrap; }
  .counter, .status { white-space: nowrap; }
  .actions :global(button), .actions :global(a) { white-space: nowrap; }
  /* unfolded foldable / small tablet: the same bar, tighter (preview as an icon, no "copy all") */
  @media (max-width: 1100px) {
    .bar { gap: 8px; padding: 0 10px; }
    .stats { gap: 5px; }
    .sep { display: none; }
    .bl, .ca { display: none; }
  }
  .status { display: inline-flex; align-items: center; gap: 5px; font-size: var(--fs-xs); font-weight: 700; padding: 3px 9px; border-radius: 999px; margin-inline-start: 6px; }
  .status.ok   { color: var(--ok);   background: color-mix(in srgb, var(--ok) 12%, transparent); }
  .status.warn { color: var(--warn); background: color-mix(in srgb, var(--warn) 12%, transparent); }
  .status.over { color: var(--err);  background: color-mix(in srgb, var(--err) 12%, transparent); }
  .status.empty { color: var(--tx1); background: var(--bg2); }
  .status .n { font-size: 10px; padding: 0 5px; border-radius: 999px; background: var(--tx1); color: var(--bg0); line-height: 15px; }
  .status.warn .n { background: var(--warn); }
  .status.over .n { background: var(--err); }
  .actions { display: flex; gap: 6px; flex-shrink: 0; }
</style>
