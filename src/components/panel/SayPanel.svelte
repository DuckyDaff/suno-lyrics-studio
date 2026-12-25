<script>
  /** How the vocalized words are written for Suno: a ו that nikud replaced, and words with a dagesh that Suno may sing soft. */
  import { sayings, sayWord, sayBack, sayAll, sayForget, fillVav, applyAll, lock } from '../../lib/songTools.js';
  import { t } from '../../lib/i18n.js';

  let open = $state(false);
  const thin = $derived($sayings.thin), risky = $derived($sayings.risky), done = $derived($sayings.done), kept = $derived($sayings.kept), book = $derived($sayings.book);
</script>

{#if book || thin.length || risky.length || done.length}
  <div class="fx say">
    {#if book}
      <div class="row">
        <span class="what">{$t('sayOld')} <small>{$t('sayOldWhy')}</small></span>
        <button class="act" onclick={() => applyAll('fresh')} disabled={$lock}>{$t('sayOldBtn')}</button>
      </div>
    {/if}
    {#if thin.length}
      <div class="row">
        <span class="what">{$t('sayThin', { n: thin.length })} <small dir="rtl">{thin.slice(0, 3).map(([w, f]) => `${w} ← ${f}`).join(' · ')}</small></span>
        <button class="act" onclick={fillVav} disabled={$lock}>{$t('sayThinBtn')}</button>
      </div>
    {/if}
    {#if risky.length || done.length}
      <button class="hd" aria-expanded={open} onclick={() => (open = !open)}>{risky.length ? $t('sayRisky', { n: risky.length }) : $t('sayNoRisky')} <span class="car" aria-hidden="true">{open ? '▴' : '▾'}</span></button>
      {#if open}
        {#if risky.length}
          <p>{$t('sayWhy')}</p>
          <div class="chips" dir="rtl">
            {#each risky as [w, how] (w)}<button class="chip" onclick={() => sayWord(w)} disabled={$lock} aria-label={$t('sayWord', { w, how })}><b>{w}</b> <span>{how}</span></button>{/each}
          </div>
          {#if kept.length}
            <p>{$t('sayKept')}</p>
            <div class="chips" dir="rtl">
              {#each kept as [w, how] (w)}<button class="chip" onclick={() => sayForget(w)} aria-label={$t('sayForget', { how })}><b>{how}</b> <span aria-hidden="true">✕</span></button>{/each}
            </div>
          {/if}
          {#if risky.length > 1}<div><button class="act" onclick={sayAll} disabled={$lock}>{$t('sayAll')}</button></div>{/if}
        {/if}
        {#if done.length}
          <p>{$t('sayDone')}</p>
          <div class="chips" dir="rtl">
            {#each done as [how, w] (how)}<button class="chip on" onclick={() => sayBack(w)} disabled={$lock} aria-label={$t('sayBack', { w, how })}><b>{how}</b> <span>{w}</span></button>{/each}
          </div>
        {/if}
      {/if}
    {/if}
  </div>
{/if}

<style>
  .say { display: flex; flex-direction: column; gap: 8px; padding: 8px 10px; border-radius: var(--r2); background: var(--bg2); border: 1px dashed var(--line2); font-size: var(--fs-xs); line-height: 1.5; }
  .row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .what { flex: 1; min-width: 180px; font-weight: 700; color: var(--tx1); }
  .what small { display: block; font-weight: 400; font-size: var(--fs-sm); color: var(--tx2); }
  .hd { text-align: start; font-weight: 700; color: var(--tx1); }
  .hd:hover { color: var(--accent); }
  .car { font-size: var(--fs-3xs); }
  p { color: var(--tx2); }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip { display: inline-flex; align-items: baseline; gap: 7px; padding: 5px 11px; border-radius: var(--pill); background: var(--bg1); border: 1px solid var(--line2); font-size: var(--fs-sm); }
  .chip b { font-weight: 700; color: var(--tx0); }
  .chip span { color: var(--tx2); }
  .chip:hover:not(:disabled) { border-color: var(--accent); }
  .chip.on { background: var(--accent-bg); border-color: var(--accent-bd); }
  .act { padding: 5px 12px; border-radius: var(--pill); font-weight: 800; color: var(--accent); background: var(--accent-bg); border: 1px solid var(--accent-bd); }
  .act:disabled, .chip:disabled { opacity: .6; }
</style>
