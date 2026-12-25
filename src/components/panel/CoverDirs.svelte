<script>
  /** Directions for the cover: one click fills the form. */
  import { coverState as cv, setCover } from '../../lib/coverState.js';
  import { dirs, ideasBusy, useIdea } from '../../lib/coverRun.js';
  import { t } from '../../lib/i18n.js';
  import Button from '../ui/Button.svelte';
</script>

{#if $cv.dirs || $ideasBusy}
  <section class="out">
    <div class="hd">
      <span class="lbl">{$t('cvIdeas')} {#if $ideasBusy}<span class="ph">{$t('cvIdeasBusy')}</span>{/if}</span>
      <Button size="sm" variant="ghost" icon="x" title={$t('clear')} onclick={() => setCover({ dirs: '' })} disabled={$ideasBusy} />
    </div>
    <ul class="ideas">{#each $dirs as it, i (i)}<li><button onclick={() => useIdea(it)}><span class="n">{i + 1}</span>{it}</button></li>{/each}</ul>
  </section>
{/if}

<style>
  .lbl { font-size: var(--fs-xs); font-weight: 700; color: var(--tx1); }
  .out { display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: var(--r3); background: var(--bg1); border: 1px solid var(--line); }
  .hd { display: flex; align-items: center; gap: 6px; }
  .hd .lbl { flex: 1; display: flex; gap: 8px; align-items: center; }
  .ph { font-size: var(--fs-xs); color: var(--accent); font-weight: 600; }
  .ideas { list-style: none; display: flex; flex-direction: column; gap: 6px; }
  .ideas button { width: 100%; display: flex; gap: 10px; align-items: flex-start; text-align: start; padding: 9px 12px; border-radius: var(--r2); background: var(--bg2); border: 1px solid var(--line); font-size: var(--fs-sm); line-height: 1.5; color: var(--tx0); }
  .ideas button:hover { border-color: var(--accent); }
  .ideas .n { flex-shrink: 0; width: 20px; height: 20px; border-radius: 50%; display: grid; place-items: center; font-size: var(--fs-2xs); font-weight: 700; background: var(--bg3); color: var(--tx1); }
</style>
