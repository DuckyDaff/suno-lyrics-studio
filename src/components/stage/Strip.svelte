<script>
  /** The whole song as one coloured strip: a block for every section, as wide as its bars; stripes = no singing. */
  import { t } from '../../lib/i18n.js';

  /** blocks: lib/strip.js — onpick(id): the blocks are buttons — thin: a picture only (the songs list) */
  let { blocks = [], sel = null, onpick = null, thin = false } = $props();
  /* a name that does not fit in its block is left out: how much room it needs, by its length */
  const need = n => (n <= 4 ? 'n4' : n <= 5 ? 'n5' : n <= 8 ? 'n8' : 'n9');
  const count = b => (b.bars ? $t('stBars', { n: b.bars }) : b.lines ? $t('spLines', { n: b.lines }) : $t('spEmpty'));
</script>

{#if thin}
  <div class="strip thin" aria-hidden="true">
    {#each blocks as b (b.id)}<i class:music={b.music} class:empty={b.empty && !b.music} style="flex:{b.size};--c:{b.color}"></i>{/each}
  </div>
{:else}
  <div class="strip" role="group" aria-label={$t('spStrip')}>
    {#each blocks as b (b.id)}
      <button class:music={b.music} class:empty={b.empty && !b.music} class:sel={sel === b.id} style="flex:{b.size};--c:{b.color}" disabled={!onpick}
              title="{b.label}, {count(b)}" aria-label="{b.label}, {count(b)}" aria-pressed={sel === b.id} onclick={() => onpick?.(b.id)}>
        <span class={need(b.label.length)}>{b.label}</span>{#if b.bars}<small>{b.bars}</small>{/if}
      </button>
    {/each}
  </div>
{/if}

<style>
  .strip { display: flex; gap: 2px; height: 38px; min-width: 0; }
  button {
    min-width: 0; overflow: hidden; display: flex; align-items: center; justify-content: space-between; gap: 4px; padding: 0 7px;
    border-radius: 3px; background: var(--c); color: var(--on-part); font-size: 13px; font-weight: 600; white-space: nowrap; container-type: inline-size;
  }
  button:disabled { opacity: 1; cursor: default; }
  span { overflow: hidden; }
  small { font-size: 13px; font-weight: 400; }
  /* a block too narrow for both keeps the name; too narrow for the name keeps the colour */
  @container (max-width: 58px) { small { display: none; } }
  @container (max-width: 25px) { .n4 { display: none; } }
  @container (max-width: 37px) { .n5 { display: none; } }
  @container (max-width: 58px) { .n8 { display: none; } }
  @container (max-width: 82px) { .n9 { display: none; } }
  .music { background: repeating-linear-gradient(135deg, color-mix(in srgb, var(--c) 60%, var(--bg1)) 0 6px, color-mix(in srgb, var(--c) 40%, var(--bg1)) 6px 12px); color: var(--tx0); }
  .empty { background: color-mix(in srgb, var(--c) 10%, var(--bg0)); box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--c) 60%, var(--bg0)); color: var(--tx1); }
  .sel { outline: 2px solid var(--tx0); outline-offset: -2px; }
  .thin { height: 12px; }
  .thin i { background: var(--c); border-radius: 2px; min-width: 2px; }
  .thin i.music { background: repeating-linear-gradient(135deg, color-mix(in srgb, var(--c) 60%, var(--bg1)) 0 4px, color-mix(in srgb, var(--c) 36%, var(--bg1)) 4px 8px); }
  .thin i.empty { background: transparent; box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--c) 60%, var(--bg1)); }
  @media (max-width: 1100px) { button { padding: 0 4px; justify-content: center; } }
  @media (max-width: 768px) { .strip:not(.thin) { height: 34px; } }
</style>
