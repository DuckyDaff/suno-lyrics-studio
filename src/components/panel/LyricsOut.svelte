<script>
  /** The lyrics Claude wrote: progress, nikud, preparing for Suno, and into the song. */
  import { genState as g } from '../../lib/genState.js';
  import { phase } from '../../lib/ai.js';
  import { design, t } from '../../lib/i18n.js';
  import {
    mine, working, lyricRun, wild, shown, bare, run, swapPrev, vocalizeOut, fixOut, revertFix, applyLyrics, applyStyle, copyOut, clearOut,
  } from '../../lib/create.js';
  import Button from '../ui/Button.svelte';
  import SunoFixPanel from './SunoFixPanel.svelte';
  import WordsView from './WordsView.svelte';

  /** onapplied(n): called after the words went into the song */
  let { onapplied } = $props();
  const nikudBusy = $derived($mine?.step === 'nikud');
  const fixBusy = $derived($mine?.step === 'fix');
  function apply(replace) { const n = applyLyrics(replace); if (n) onapplied?.(n); }
</script>

{#if $g.output || $lyricRun}
  <section class="out">
    <div class="hd">
      <span class="lbl"><span class="lb">{$t('aiResult')}</span> {#if fixBusy}<span class="ph"><span class="emj">🗣</span> {$t('fxBusy')}</span><span class="dots">●●●</span>{:else if nikudBusy}<span class="ph">{$t('aiNikud')}</span><span class="dots">●●●</span>{:else if $lyricRun}<span class="ph">{$phase === 'writing' ? $t('aiWriting') : $phase === 'fixing' ? $t('aiFixing') : $phase === 'retry' ? $t('aiRetry') : $phase === 'connecting' ? $t('aiConnecting') : $t('aiThinking')}</span><span class="dots">●●●</span>{/if}</span>
      {#if $g.usage}<span class="counter">{$g.usage.out} tok</span>{/if}
      {#if $bare}<button class="nkBtn" title={$t('aiNikudAllTitle', { n: $bare })} onclick={vocalizeOut} disabled={$working}>נ׳ {$t('aiNikudAll')} <span class="n">{$bare}</span></button>{/if}
      {#if $g.prev && !$lyricRun}<button class="nkBtn prev" title={$t('aiPrevTitle')} onclick={swapPrev}><span class="emj">↩</span> {$t('aiPrev')}</button>{/if}
      <Button size="sm" variant="ghost" icon="copy" title={$t('copyLyrics')} onclick={copyOut} />
      <Button size="sm" variant="ghost" icon="x" title={$t('clear')} onclick={clearOut} disabled={!!$lyricRun} />
    </div>

    {#if $g.outMode === 'wild' && ($wild.title || $wild.style)}
      <div class="wildhd">
        {#if $wild.title}<div class="wt">{$wild.title}</div>{/if}
        {#if $wild.style}<div class="ws mono">{$wild.style}</div>{/if}
      </div>
    {/if}
    <div class="boxWrap">
      {#if $design === 'new'}<div class="box" class:dim={nikudBusy}><WordsView text={$shown} /></div>
      {:else}<pre class="box" class:dim={nikudBusy} dir="auto">{$shown}</pre>{/if}
      {#if nikudBusy}
        <div class="nkBanner"><span class="spin"></span><span>{$t('aiNikudBanner')}</span>{#if $mine.prog}<span class="mono">{$mine.prog}</span>{/if}</div>
      {/if}
    </div>

    {#if fixBusy}
      <SunoFixPanel busy={true} />
    {:else if !$lyricRun && $g.output && ($g.outMode === 'song' || $g.outMode === 'wild')}
      <SunoFixPanel info={$g.fix} disabled={$working} text={$shown} onRun={fixOut} onRevert={revertFix} />
    {/if}
    {#if !$lyricRun && $g.output}
      <div class="apply">
        {#if $g.outMode === 'song' || $g.outMode === 'wild'}
          <Button variant="primary" icon="check" onclick={() => apply(true)}>{$t('aiReplace')}</Button>
          <Button icon="plus" onclick={() => apply(false)}>{$t('aiAppend')}</Button>
          {#if $g.outMode === 'wild' && $wild.style}<Button variant="ghost" onclick={applyStyle}>{$t('aiApplyStyle')}</Button>{/if}
          <Button variant="ghost" icon="undo" onclick={() => run($g.outMode)} disabled={$working}>{$t('aiAgain')}</Button>
        {:else if $g.outMode === 'style'}
          <Button variant="primary" icon="check" onclick={applyStyle}>{$t('aiApplyStyle')}</Button>
        {/if}
      </div>
    {/if}
  </section>
{/if}

<style>
  .out { display: flex; flex-direction: column; gap: 8px; border-top: 1px solid var(--line); padding-top: 12px; }
  .hd { display: flex; align-items: center; gap: 8px; }
  .lbl { flex: 1; font-size: var(--fs-sm); font-weight: 700; color: var(--tx1); }
  .ph { font-weight: 500; color: var(--accent); margin-inline-start: 6px; font-size: var(--fs-xs); }
  .dots { color: var(--accent); font-size: 8px; letter-spacing: 2px; animation: pulse 1s infinite; }
  @keyframes pulse { 50% { opacity: .3; } }
  .boxWrap { position: relative; }
  .box.dim { opacity: .45; }
  .nkBanner { position: absolute; inset: auto 0 0 0; margin: 0 10px 10px; display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-radius: var(--r2); background: var(--bg1); border: 1px solid var(--accent); color: var(--tx0); font-weight: 700; font-size: var(--fs-sm); box-shadow: var(--shadow); }
  .spin { width: 14px; height: 14px; border-radius: 50%; border: 2px solid var(--accent); border-top-color: transparent; animation: spin .8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .nkBtn { display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border-radius: var(--pill); font-size: var(--fs-xs); font-weight: 700; color: var(--warn); background: color-mix(in srgb, var(--warn) 12%, transparent); border: 1px solid color-mix(in srgb, var(--warn) 40%, transparent); }
  .nkBtn .n { font-size: var(--fs-3xs); padding: 0 5px; border-radius: var(--pill); background: var(--warn); color: var(--bg0); }
  .box { background: var(--bg2); border: 1px solid var(--line); border-radius: var(--r2); padding: 12px 14px; font-family: var(--font-ui); font-size: var(--fs-md); line-height: 1.7; white-space: pre-wrap; word-break: break-word; max-height: 50vh; overflow: auto; min-height: 60px; }
  .wildhd { display: flex; flex-direction: column; gap: 4px; }
  .wt { font-size: var(--fs-lg); font-weight: 700; }
  .ws { font-size: var(--fs-2xs); color: var(--tx1); direction: ltr; text-align: left; }
  .apply { display: flex; flex-wrap: wrap; gap: 6px; }
  :global(.tab.wide) .out { border-top: none; padding-top: 0; }
  :global(.tab.wide) .box { font-size: var(--fs-sm); max-height: calc(100dvh - var(--top-h) - var(--export-h) - 150px); }
</style>
