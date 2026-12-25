<script>
  /** 🎭 A style and a voice of its own for each kind of section. */
  import { genState as g } from '../../lib/genState.js';
  import { settings } from '../../lib/settings.js';
  import { MIX_SLOTS, VOICES, shuffleMix, clearMix } from '../../lib/create.js';
  import { FORM_GROUPS } from '../../lib/data/forms.js';
  import { t } from '../../lib/i18n.js';
</script>

<div class="mix" class:on={$g.mixOn}>
  <div class="mixhd">
    <label class="chk big"><input type="checkbox" bind:checked={$g.mixOn} /> <span class="emj">🎭</span> {$t('aiMix')}</label>
    <span class="mixbtns">
      <button class="linkBtn" onclick={shuffleMix}><span class="emj">🎲</span> {$t('aiMixShuffle')}</button>
      {#if $g.mixOn}<button class="linkBtn dim" onclick={clearMix}>{$t('clear')}</button>{/if}
    </span>
  </div>
  {#if $g.mixOn}
    <p class="faint hint">{$t('aiMixHint')}</p>
    {#each MIX_SLOTS as [k, lbl]}
      <div class="mixrow">
        <span class="slot">{$t(lbl)}</span>
        <select class="field" aria-label={$t(lbl) + ': ' + $t('mixStyle')} bind:value={$g.mix[k].form}>
          <option value="">{$t('aiSameAsMain')}</option>
          {#each FORM_GROUPS as fg}<optgroup label={$settings.lang === 'he' ? fg.he : fg.en}>{#each fg.items as f}<option value={f}>{f}</option>{/each}</optgroup>{/each}
        </select>
        <select class="field" aria-label={$t(lbl) + ': ' + $t('mixVoice')} bind:value={$g.mix[k].voice}>
          <option value="">{$t('aiAutoVoice')}</option>
          {#each VOICES as v}<option value={v}>{v}</option>{/each}
        </select>
      </div>
    {/each}
    <input class="field" bind:value={$g.mix.notes} placeholder={$t('aiMixNotesPh')} />
  {/if}
</div>

<style>
  .mix { display: flex; flex-direction: column; gap: 6px; padding: 8px 10px; background: var(--bg2); border-radius: var(--r2); border: 1px solid var(--line); }
  .mix.on { border-color: var(--accent-bd); }
  .mixhd { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .mixbtns { display: flex; gap: 10px; }
  .chk { display: flex; align-items: center; gap: 6px; font-weight: 600; cursor: pointer; min-width: 0; }
  .chk.big { font-size: var(--fs-sm); color: var(--tx0); }
  .chk input { accent-color: var(--accent); }
  .linkBtn { font-size: var(--fs-xs); font-weight: 700; color: var(--accent); white-space: nowrap; }
  .linkBtn.dim { color: var(--tx2); }
  .hint { font-size: var(--fs-2xs); line-height: 1.45; }
  .mixrow { display: grid; grid-template-columns: 52px 1fr 1fr; gap: 4px; align-items: center; }
  .mixrow .field { padding: 6px 6px; font-size: var(--fs-2xs); min-width: 0; }
  .slot { font-size: var(--fs-2xs); font-weight: 700; color: var(--tx1); }
</style>
