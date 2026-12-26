<script>
  /** One stage: its content scrolls, its main button stays at the bottom. */
  import { sub } from '../../lib/stage.js';
  import { t } from '../../lib/i18n.js';
  import StageIdea from './StageIdea.svelte';
  import StageSound from './StageSound.svelte';
  import StageWords from './StageWords.svelte';
  import StageSuno from './StageSuno.svelte';
  import StageMaster from './StageMaster.svelte';
  import StageTags from './StageTags.svelte';
  import ActionBar from './ActionBar.svelte';

  let { which, bar = false } = $props();
  const NAMES = { idea: 'stIdea', sound: 'stSound', words: 'stWords', suno: 'stSuno', master: 'stMaster' };
  const tags = $derived(bar && $sub === 'tags');
  let box = $state(null);
  $effect(() => { which; tags; if (box) box.scrollTop = 0; });
</script>

<section class="stage" aria-label={$t(NAMES[which])}>
  <div class="in" bind:this={box}>
    {#if tags}<StageTags />
    {:else if which === 'idea'}<StageIdea />
    {:else if which === 'sound'}<StageSound />
    {:else if which === 'words'}<StageWords />
    {:else if which === 'master'}<StageMaster />
    {:else}<StageSuno />{/if}
  </div>
  {#if bar}<ActionBar stage={which} />{/if}
</section>

<style>
  .stage { display: flex; flex-direction: column; min-width: 0; min-height: 0; background: var(--bg1); border-inline-start: 1px solid var(--line); }
  .in { flex: 1; min-height: 0; overflow-y: auto; padding: 14px 18px 20px; display: flex; flex-direction: column; gap: 12px; }
  .in > :global(*) { flex-shrink: 0; }
  @media (max-width: 1100px) { .in { padding: 11px 14px 16px; gap: 10px; } }
  @media (max-width: 768px) { .stage { border: 0; } }
</style>
