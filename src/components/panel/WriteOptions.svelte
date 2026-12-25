<script>
  /** How Claude writes: nikud, preparing for Suno, the signature in the intro, the model (and by which parts). */
  import { genState as g } from '../../lib/genState.js';
  import { song } from '../../lib/song.js';
  import { settings, setSetting } from '../../lib/settings.js';
  import { activeArtist } from '../../lib/artists.js';
  import { savedTags, saveTag, removeTag } from '../../lib/create.js';
  import { t } from '../../lib/i18n.js';

  /** structure: also offer "by the parts that are in the song" */
  let { structure = true } = $props();
  const tag = $derived(($settings.producerTag || '').trim());
</script>

<div class="opts">
  {#if structure}<label class="chk"><input type="checkbox" bind:checked={$g.useStructure} /> {$t('aiUseStructure')} <span class="faint mono">{$song.sections.map(x => x.name).join(' · ')}</span></label>{/if}
  <label class="chk"><input type="checkbox" checked={$settings.autoNikud} onchange={e => setSetting('autoNikud', e.target.checked)} /> {$t('aiAutoNikud')}</label>
  {#if $settings.autoNikud}<label class="chk" title={$t('sayModeTitle')}><input type="checkbox" checked={$settings.sunoNikud !== false} onchange={e => setSetting('sunoNikud', e.target.checked)} /> {$t('sayMode')}</label>{/if}
  <label class="chk" title={$t('fxTitle')}><input type="checkbox" checked={$settings.autoSunoFix} onchange={e => setSetting('autoSunoFix', e.target.checked)} /> <span class="emj">🗣</span> {$t('fxAuto')}</label>
  <label class="chk"><input type="checkbox" checked={$settings.producerTagOn} onchange={e => setSetting('producerTagOn', e.target.checked)} /> {$t('aiTag')}
    {#if $activeArtist?.tag}<span class="artTag mono" dir="ltr">{$activeArtist.tag}</span><span class="faint">{$t('arTagFrom', { name: $activeArtist.name })}</span>{:else}
    <input class="field tagIn" value={$settings.producerTag} oninput={e => setSetting('producerTag', e.target.value)} placeholder="It's a Denver Production" dir="ltr" />
    <button class="tagSave" type="button" onclick={saveTag} disabled={!tag || $savedTags.includes(tag)} title={$t('aiTagSaveTitle')}><span class="emj">💾</span><span class="noem">{$t('save')}</span></button>{/if}</label>
  {#if $savedTags.length && !$activeArtist?.tag}
    <div class="tagList">
      {#each $savedTags as tg (tg)}
        <span class="tagChip" class:on={tg === tag}>
          <button type="button" class="pick" onclick={() => setSetting('producerTag', tg)} title={$t('aiTagUse')}>{tg}</button>
          <button type="button" class="x" onclick={() => removeTag(tg)} title={$t('delete')}>×</button>
        </span>
      {/each}
    </div>
  {/if}
  <div class="model">
    <span>{$t('aiModel')}</span>
    <button class:on={$settings.aiModel !== 'fast'} aria-pressed={$settings.aiModel !== 'fast'} onclick={() => setSetting('aiModel', 'quality')}>{$t('aiQuality')}</button>
    <button class:on={$settings.aiModel === 'fast'} aria-pressed={$settings.aiModel === 'fast'} onclick={() => setSetting('aiModel', 'fast')}>{$t('aiFast')}</button>
  </div>
</div>

<style>
  .opts { display: flex; flex-direction: column; gap: 6px; padding: 8px 10px; background: var(--bg2); border-radius: var(--r2); border: 1px solid var(--line); }
  .chk { display: flex; align-items: center; gap: 6px; font-size: var(--fs-xs); font-weight: 600; color: var(--tx1); cursor: pointer; min-width: 0; }
  .chk span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: var(--fs-3xs); }
  .chk input { accent-color: var(--accent); }
  .chk span.emj { font-size: inherit; overflow: visible; }
  .artTag { font-size: var(--fs-2xs); padding: 2px 8px; border-radius: var(--pill); background: var(--accent-bg); color: var(--accent); border: 1px solid var(--accent-bd); }
  .tagIn { flex: 1; padding: 4px 8px; font-size: var(--fs-2xs); font-family: var(--font-mono); min-width: 0; }
  .tagSave { font-size: var(--fs-sm); padding: 2px 6px; border-radius: var(--r1); border: 1px solid var(--line); background: var(--bg2); }
  .tagSave:disabled { opacity: .35; }
  .tagList { display: flex; flex-wrap: wrap; gap: 5px; padding-inline-start: 22px; }
  .tagChip { display: inline-flex; align-items: center; border-radius: var(--pill); border: 1px solid var(--line); background: var(--bg2); font-family: var(--font-mono); font-size: var(--fs-2xs); direction: ltr; overflow: hidden; }
  .tagChip.on { border-color: var(--accent); background: var(--accent-bg); color: var(--accent); }
  .tagChip .pick { padding: 3px 9px; }
  .tagChip .x { padding: 3px 7px; color: var(--tx2); border-inline-start: 1px solid var(--line); }
  .tagChip .x:hover { color: var(--err); }
  .model { display: flex; align-items: center; gap: 4px; font-size: var(--fs-xs); color: var(--tx2); font-weight: 600; }
  .model button { padding: 3px 9px; border-radius: var(--pill); font-size: var(--fs-2xs); font-weight: 700; color: var(--tx2); border: 1px solid var(--line); }
  .model button.on { color: var(--accent); background: var(--accent-bg); border-color: var(--accent-bd); }
</style>
