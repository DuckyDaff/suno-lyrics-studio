<script>
  /** Title ideas: one click names the song. */
  import { genState as g, setGen } from '../../lib/genState.js';
  import { mine, lyricRun, working, titles, applyTitle, runExtra } from '../../lib/create.js';
  import { t } from '../../lib/i18n.js';
  import Button from '../ui/Button.svelte';
  const running = $derived($mine?.mode === 'titles');
</script>

{#if $g.titles || running}
  <section class="out">
    <div class="hd">
      <span class="lbl">{$t('aiTitles')} {#if running}<span class="ph">{$t('aiThinking')}</span><span class="dots">●●●</span>{/if}</span>
      <Button size="sm" variant="ghost" icon="x" title={$t('clear')} onclick={() => setGen({ titles: '' })} disabled={running} />
    </div>
    <ul class="titles">{#each $titles as tt}<li><button onclick={() => applyTitle(tt)} disabled={!!$lyricRun && $g.outMode === 'wild'}>{tt}</button></li>{/each}</ul>
    {#if !$working}<div class="apply"><Button variant="ghost" size="sm" icon="undo" onclick={() => runExtra('titles')}>{$t('aiAgain')}</Button></div>{/if}
  </section>
{/if}

<style>
  .out { display: flex; flex-direction: column; gap: 8px; border-top: 1px solid var(--line); padding-top: 12px; }
  :global(.tab.wide) .out { border-top: none; padding-top: 0; }
  .hd { display: flex; align-items: center; gap: 8px; }
  .lbl { flex: 1; font-size: var(--fs-sm); font-weight: 700; color: var(--tx1); }
  .ph { font-weight: 500; color: var(--accent); margin-inline-start: 6px; font-size: var(--fs-xs); }
  .dots { color: var(--accent); font-size: 8px; letter-spacing: 2px; animation: pulse 1s infinite; }
  @keyframes pulse { 50% { opacity: .3; } }
  .titles { list-style: none; display: flex; flex-direction: column; gap: 4px; }
  .titles button { width: 100%; text-align: start; padding: 8px 12px; border-radius: var(--r2); background: var(--bg2); border: 1px solid var(--line); font-size: var(--fs-md); }
  .titles button:hover:not(:disabled) { border-color: var(--accent-bd); color: var(--accent); }
  .titles button:disabled { opacity: .55; }
  .apply { display: flex; flex-wrap: wrap; gap: 6px; }
</style>
