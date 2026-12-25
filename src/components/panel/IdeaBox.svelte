<script>
  /** 💡 "What is the song about?" with 3 suggested ideas, clear and bring back. */
  import { genState as g, setGen, restoreCleared } from '../../lib/genState.js';
  import { ideas, ideasBusy, suggestIdeas, clearIdea, useIdea, working } from '../../lib/create.js';
  import { t } from '../../lib/i18n.js';

  let { rows = 4 } = $props();
  $effect(() => { if ($g.idea && $g.cleared) setGen({ cleared: '' }); });
</script>

<div class="ideaHd">
  <label for="ai-idea">{$t('aiIdea')}</label>
  <span class="ideaTools">
  {#if $g.idea.trim()}<button class="clrBtn" onclick={clearIdea} title={$t('aiIdeaClearTitle')}><span class="emj">🗑</span> {$t('clear')}</button>
  {:else if $g.cleared}<button class="clrBtn" onclick={restoreCleared}><span class="emj">↩</span> {$t('aiIdeaRestore')}</button>{/if}
  <button class="ideaBtn" onclick={suggestIdeas} disabled={$ideasBusy || $working} title={$t('aiIdeasTitle')}>
    <span class="emj">💡</span> {$ideasBusy ? $t('aiIdeasBusy') : $ideas.length ? $t('aiIdeasMore') : $t('aiIdeas')}
  </button>
  </span>
</div>
<textarea id="ai-idea" class="field" {rows} bind:value={$g.idea} placeholder={$t('aiIdeaPh')}></textarea>
{#if $ideas.length}
  <ul class="ideas">
    {#each $ideas as it, i (i)}
      <li><button onclick={() => useIdea(it)}><span class="n">{i + 1}</span>{it}</button></li>
    {/each}
  </ul>
{/if}

<style>
  label { font-size: var(--fs-sm); font-weight: 700; color: var(--tx1); }
  textarea.field { font-size: var(--fs-md); line-height: 1.55; }
  :global(.tab.wide) textarea.field { min-height: 120px; font-size: var(--fs-lg); }
  .ideaHd { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .ideaTools { display: flex; gap: 6px; align-items: center; }
  .clrBtn { padding: 5px 11px; border-radius: var(--pill); font-size: var(--fs-xs); font-weight: 700; color: var(--tx1); background: var(--bg2); border: 1px solid var(--line); white-space: nowrap; }
  .clrBtn:hover { color: var(--err); border-color: color-mix(in srgb, var(--err) 45%, transparent); }
  .ideaBtn { padding: 5px 11px; border-radius: var(--pill); font-size: var(--fs-xs); font-weight: 700; color: var(--warn); background: color-mix(in srgb, var(--warn) 12%, transparent); border: 1px solid color-mix(in srgb, var(--warn) 40%, transparent); white-space: nowrap; }
  .ideaBtn:hover:not(:disabled) { background: color-mix(in srgb, var(--warn) 22%, transparent); }
  .ideas { list-style: none; display: flex; flex-direction: column; gap: 6px; }
  .ideas button { width: 100%; display: flex; gap: 10px; align-items: flex-start; text-align: start; padding: 9px 12px; border-radius: var(--r2); background: var(--bg2); border: 1px solid var(--line); font-size: var(--fs-sm); line-height: 1.5; color: var(--tx0); }
  .ideas button:hover { border-color: var(--warn); background: color-mix(in srgb, var(--warn) 8%, var(--bg2)); }
  .ideas .n { flex-shrink: 0; width: 20px; height: 20px; border-radius: 50%; display: grid; place-items: center; font-size: var(--fs-2xs); font-weight: 700; background: var(--bg3); color: var(--tx1); }
</style>
