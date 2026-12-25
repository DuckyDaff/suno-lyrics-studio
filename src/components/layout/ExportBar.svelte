<script>
  import { SUNO_CREATE_URL } from '../../lib/suno.js';
  import { t } from '../../lib/i18n.js';
  import { previewOpen } from '../../lib/ui.js';
  import { pending, pendingAsk } from '../../lib/pending.js';
  import { outgoing as o, issueText, copy, launch } from '../../lib/send.js';
  import Button from '../ui/Button.svelte';
  import Icon from '../ui/Icon.svelte';

  const issueTitle = $derived($t && $o.issues.map(i => (i.level === 'err' ? '✖ ' : '⚠ ') + issueText(i)).join('\n'));
</script>

<div class="bar">
  <div class="stats">
    <span class="lbl">{$t('lyrics')}</span><span class="counter {$o.lyrLevel === 'ok' ? '' : $o.lyrLevel}">{$o.lyrics.length} / {$o.lim.lyrics}</span>
    <span class="sep">·</span>
    <span class="lbl">{$t('style')}</span><span class="counter {$o.styLevel === 'ok' ? '' : $o.styLevel}">{$o.style.length} / {$o.lim.style}</span>
    {#if $pending}
      <button class="status warn" title={$t('pdBarTitle')} onclick={() => pendingAsk.set({ kind: '', go: null })}>
        <Icon name="alert" size={13} /> {$t($pending.writing ? 'pdBarWriting' : 'pdBar')}
      </button>
    {:else}
    <button class="status {$o.status}" title={issueTitle} onclick={() => previewOpen.set(true)}>
      <Icon name={$o.status === 'ok' ? 'check' : $o.status === 'empty' ? 'pen' : 'alert'} size={13} />
      {$t($o.status === 'ok' ? 'statusOk' : $o.status === 'empty' ? 'statusEmpty' : $o.lyrLevel === 'over' || $o.styLevel === 'over' ? 'statusOver' : $o.errs ? 'statusErrs' : $o.warns ? 'statusWarns' : 'statusWarn')}
      {#if $o.issues.length}<span class="n">{$o.issues.length}</span>{/if}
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
  .status { display: inline-flex; align-items: center; gap: 5px; font-size: var(--fs-xs); font-weight: 700; padding: 3px 9px; border-radius: var(--pill); margin-inline-start: 6px; }
  .status.ok   { color: var(--ok);   background: color-mix(in srgb, var(--ok) 12%, transparent); }
  .status.warn { color: var(--warn); background: color-mix(in srgb, var(--warn) 12%, transparent); }
  .status.over { color: var(--err);  background: color-mix(in srgb, var(--err) 12%, transparent); }
  .status.empty { color: var(--tx1); background: var(--bg2); }
  .status .n { font-size: var(--fs-3xs); padding: 0 5px; border-radius: var(--pill); background: var(--tx1); color: var(--bg0); line-height: 15px; }
  .status.warn .n { background: var(--warn); }
  .status.over .n { background: var(--err); }
  .actions { display: flex; gap: 6px; flex-shrink: 0; }
</style>
