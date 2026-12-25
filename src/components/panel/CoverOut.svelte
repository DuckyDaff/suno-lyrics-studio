<script>
  /** The cover Claude wrote: progress, nikud, preparing for Suno, and saving it as a song. */
  import { coverState as cv, coverStep } from '../../lib/coverState.js';
  import { busy, phase } from '../../lib/ai.js';
  import { cover, bare, run, swapPrev, fixOut, revertFix, vocalize, applyNew, applyReplace, copyOut, clearOut } from '../../lib/coverRun.js';
  import { design, t } from '../../lib/i18n.js';
  import SunoFixPanel from './SunoFixPanel.svelte';
  import WordsView from './WordsView.svelte';
  import Button from '../ui/Button.svelte';

  /** onapplied(n): called after the cover became the open song */
  let { onapplied } = $props();
  const nikudBusy = $derived($coverStep === 'nikud');
  const fixBusy = $derived($coverStep === 'fix');
  function saveNew() { const n = applyNew(); if (n) onapplied?.(n); }
  function replaceSong() { const n = applyReplace(); if (n) onapplied?.(n); }
</script>

{#if $cv.output || $coverStep}
  <section class="out">
    <div class="hd">
      <span class="lbl"><span class="lb">{$t('cvResult')}</span> {#if fixBusy}<span class="ph"><span class="emj">🗣</span> {$t('fxBusy')}</span>{:else if nikudBusy}<span class="ph">{$t('aiNikud')}</span>{:else if $coverStep}<span class="ph">{$phase === 'writing' ? $t('aiWriting') : $t('aiConnecting')}</span>{/if}</span>
      {#if $bare}<button class="nkBtn" onclick={vocalize}>נ׳ {$t('aiNikudAll')} <span class="n">{$bare}</span></button>{/if}
      {#if $cv.prev && !$coverStep}<button class="nkBtn prev" title={$t('aiPrevTitle')} onclick={swapPrev}><span class="emj">↩</span> {$t('aiPrev')}</button>{/if}
      <Button size="sm" variant="ghost" icon="copy" title={$t('copy')} onclick={copyOut} />
      <Button size="sm" variant="ghost" icon="x" title={$t('clear')} onclick={clearOut} disabled={!!$coverStep} />
    </div>
    {#if $cover.title || $cover.style}
      <div class="wildhd">
        {#if $cover.title}<div class="wt">{$cover.title}</div>{/if}
        {#if $cover.style}<div class="wstyle mono">{$cover.style}</div>{/if}
      </div>
    {/if}
    {#if $design === 'new'}<div class="box" class:dim={nikudBusy || fixBusy}><WordsView text={$cover.lyrics || ($cover.title || $cover.style ? '' : $cv.output)} /></div>
    {:else}<pre class="box" class:dim={nikudBusy || fixBusy} dir="auto">{$cover.lyrics || $cv.output}</pre>{/if}
    {#if fixBusy}<SunoFixPanel busy={true} />
    {:else if !$coverStep && $cover.lyrics}<SunoFixPanel info={$cv.fix} disabled={$busy} text={$cover.lyrics} onRun={fixOut} onRevert={revertFix} />{/if}
    {#if !$coverStep && $cover.lyrics}
      <div class="apply">
        <Button variant="primary" icon="check" onclick={saveNew}>{$t('cvSaveNew')}</Button>
        <Button variant="ghost" onclick={replaceSong}>{$t('cvReplace')}</Button>
        <Button variant="ghost" icon="undo" onclick={run} disabled={$busy}>{$t('aiAgain')}</Button>
      </div>
    {/if}
  </section>
{/if}

<style>
  .lbl { font-size: var(--fs-xs); font-weight: 700; color: var(--tx1); }
  .out { display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: var(--r3); background: var(--bg1); border: 1px solid var(--line); }
  .hd { display: flex; align-items: center; gap: 6px; }
  .hd .lbl { flex: 1; display: flex; gap: 8px; align-items: center; }
  .ph { font-size: var(--fs-xs); color: var(--accent); font-weight: 600; }
  .nkBtn { display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border-radius: var(--pill); font-size: var(--fs-xs); font-weight: 700; color: var(--warn); background: color-mix(in srgb, var(--warn) 12%, transparent); border: 1px solid color-mix(in srgb, var(--warn) 40%, transparent); }
  .nkBtn .n { font-size: var(--fs-3xs); padding: 0 5px; border-radius: var(--pill); background: var(--warn); color: var(--bg0); }
  .wildhd { display: flex; flex-direction: column; gap: 4px; }
  .wt { font-weight: 800; font-size: var(--fs-md); }
  .wstyle { font-size: var(--fs-xs); color: var(--tx1); direction: ltr; text-align: start; }
  .box { background: var(--bg2); border: 1px solid var(--line); border-radius: var(--r2); padding: 12px 14px; font-family: var(--font-ui); font-size: var(--fs-md); line-height: 1.7; white-space: pre-wrap; word-break: break-word; max-height: 50vh; overflow: auto; min-height: 60px; }
  .box.dim { opacity: .45; }
  .apply { display: flex; flex-wrap: wrap; gap: 6px; }
  :global(.tab.wide) .box { max-height: calc(100dvh - var(--top-h) - var(--export-h) - 200px); font-size: var(--fs-sm); }
</style>
