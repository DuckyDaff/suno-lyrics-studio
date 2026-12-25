<script>
  /** Stage 1, the idea: what the song is about, or which song to cover. */
  import { genState as g } from '../../lib/genState.js';
  import { coverState as cv, coverStep } from '../../lib/coverState.js';
  import { busy } from '../../lib/ai.js';
  import { RHYMES, mine, working, swapPrev, resetAll } from '../../lib/create.js';
  import { ideasBusy as dirsBusy, suggest, swapPrev as swapCover, resetAll as resetCover } from '../../lib/coverRun.js';
  import { LANGS } from '../../lib/data/languages.js';
  import { mode, sheet, watchWords } from '../../lib/stage.js';
  import { openTranslate } from '../../lib/translate.js';
  import { t } from '../../lib/i18n.js';
  import IdeaBox from '../panel/IdeaBox.svelte';
  import CoverForm from '../panel/CoverForm.svelte';
  import CoverDirs from '../panel/CoverDirs.svelte';
  import WriteLine from './WriteLine.svelte';
</script>

<h2>{$t('stIdea')}</h2>
<div class="s-seg">
  <button class:on={$mode === 'new'} aria-pressed={$mode === 'new'} onclick={() => mode.set('new')}>{$t('idNew')}</button>
  <button class:on={$mode === 'cover'} aria-pressed={$mode === 'cover'} onclick={() => mode.set('cover')}>{$t('idCover')}</button>
  <button onclick={() => openTranslate()}>{$t('trTitle')}</button>
</div>

{#if $mode === 'new'}
  <IdeaBox rows={4} />
  <div class="s-two s-three">
    <label class="s-fld"><span>{$t('aiLang')}</span><select class="field" bind:value={$g.language}>{#each LANGS as l}<option value={l}>{l}</option>{/each}</select></label>
    <label class="s-fld"><span>{$t('aiLength')}</span><select class="field" bind:value={$g.length}>
      <option value="short">{$t('aiShort')}</option><option value="normal">{$t('aiNormal')}</option><option value="long">{$t('aiLong')}</option>
    </select></label>
    <label class="s-fld"><span>{$t('aiRhyme')}</span><select class="field" bind:value={$g.rhyme}>{#each RHYMES as r}<option value={r}>{r}</option>{/each}</select></label>
  </div>
  <h3>{$t('idWho')}</h3>
  <input class="field" dir={$g.persona ? 'auto' : undefined} bind:value={$g.persona} placeholder={$t('aiPersonaPh')} />
  <input class="field" dir={$g.extra ? 'auto' : undefined} bind:value={$g.extra} placeholder={$t('aiExtraPh')} />
  <button class="s-row" onclick={() => sheet.set('write')}><b>{$t('idHow')}</b><span><WriteLine /></span></button>
  {#if $g.prev && !$g.output && !$mine}<button class="s-txt" title={$t('aiPrevTitle')} onclick={() => { swapPrev(); watchWords(); }}>{$t('aiPrevBack')}</button>{/if}
  <button class="s-txt end" onclick={resetAll} disabled={$working} title={$t('resetTitleCreate')}>{$t('reset')}</button>
{:else}
  <CoverForm />
  <div><button class="s-ctl" onclick={suggest} disabled={$dirsBusy || $busy || !!$coverStep}>{$dirsBusy ? $t('cvIdeasBusy') : $t('cvIdeas')}</button></div>
  <CoverDirs />
  <button class="s-row" onclick={() => sheet.set('write')}><b>{$t('idHow')}</b><span><WriteLine /></span></button>
  {#if $cv.prev && !$cv.output && !$coverStep}<button class="s-txt" title={$t('aiPrevTitle')} onclick={() => { swapCover(); watchWords(); }}>{$t('aiPrevBack')}</button>{/if}
  <button class="s-txt end" onclick={resetCover} disabled={$busy || $dirsBusy || !!$coverStep} title={$t('resetTitleCover')}>{$t('reset')}</button>
{/if}
