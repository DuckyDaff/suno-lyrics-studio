<script>
  /** 🎤 Cover: take an existing song (library / pasted / idea) and re-imagine it. */
  import { onDestroy } from 'svelte';
  import { settings, setSetting } from '../../lib/settings.js';
  import { coverState as cv, coverStep, coverErr } from '../../lib/coverState.js';
  import { busy } from '../../lib/ai.js';
  import { watching, ideasBusy, run, swapPrev, suggest, resetAll } from '../../lib/coverRun.js';
  import { t } from '../../lib/i18n.js';
  import CoverForm from './CoverForm.svelte';
  import CoverDirs from './CoverDirs.svelte';
  import CoverOut from './CoverOut.svelte';
  import Button from '../ui/Button.svelte';
  import Icon from '../ui/Icon.svelte';

  let { wide = false } = $props();
  watching.cover++;
  onDestroy(() => watching.cover--);
  /* wide layout: no empty result column until there is a result */
  const hasResult = $derived(!!($cv.output || $cv.dirs || $coverStep || $ideasBusy || $coverErr));
</script>

<div class="tab" class:wide class:solo={wide && !hasResult}>
  <div class="brief">
    <h2 class="ttl"><span class="emj">🎤</span> {$t('cvTitle')}</h2>
    <CoverForm />

    <label class="fxchk" title={$t('fxTitle')}><input type="checkbox" checked={$settings.autoSunoFix} onchange={e => setSetting('autoSunoFix', e.target.checked)} /> <span class="emj">🗣</span> {$t('fxAutoCover')}</label>
    <div class="actions">
      <Button variant={$coverStep ? 'danger' : 'primary'} icon="sparkles" onclick={run} disabled={$busy && !$coverStep}>{$coverStep ? $t('aiStop') : $t('cvRun')}</Button>
      <Button variant="ghost" onclick={suggest} disabled={$ideasBusy || $busy || !!$coverStep}><span class="emj">💡</span> {$ideasBusy ? $t('cvIdeasBusy') : $t('cvIdeas')}</Button>
      <span class="grow"></span>
      <Button variant="ghost" onclick={resetAll} disabled={$busy || $ideasBusy || !!$coverStep} title={$t('resetTitleCover')}><span class="emj">↺</span> {$t('reset')}</Button>
    </div>
    {#if $cv.prev && !$cv.output && !$coverStep}<p class="faint small"><button class="linkBtn" title={$t('aiPrevTitle')} onclick={swapPrev}><span class="emj">↩</span> {$t('aiPrevBack')}</button></p>{/if}
    {#if $coverErr}<div class="err"><Icon name="alert" size={14} /> {$coverErr}</div>{/if}
  </div>

  <div class="result">
    <CoverDirs />
    <CoverOut />
  </div>
</div>

<style>
  .linkBtn { font-size: var(--fs-xs); font-weight: 700; color: var(--accent); }
  .tab { display: flex; flex-direction: column; gap: 14px; padding: 12px 12px 24px; }
  .tab.wide { display: grid; grid-template-columns: minmax(0, 1fr) minmax(300px, 380px); gap: 18px; padding: 14px 18px 28px; align-items: start; }
  .tab.wide .result { position: sticky; top: 14px; display: flex; flex-direction: column; gap: 10px; }
  .tab.wide.solo { grid-template-columns: minmax(0, 920px); justify-content: center; }
  .tab.wide.solo .result { display: none; }
  .brief { display: flex; flex-direction: column; gap: 12px; }
  .ttl { font-size: var(--fs-lg); }
  .small { font-size: var(--fs-xs); line-height: 1.5; }
  .actions { display: flex; gap: 8px; flex-wrap: wrap; }
  .grow { flex: 1; }
  .err { display: flex; gap: 6px; align-items: flex-start; font-size: var(--fs-sm); color: var(--err); }
  .fxchk { display: flex; align-items: center; gap: 6px; font-size: var(--fs-xs); font-weight: 600; color: var(--tx1); cursor: pointer; }
  .fxchk input { accent-color: var(--accent); }
</style>
