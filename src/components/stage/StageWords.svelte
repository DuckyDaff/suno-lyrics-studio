<script>
  /** Stage 3, the words: what is left to fix, and the tools that work on the whole song. */
  import { settings } from '../../lib/settings.js';
  import { actions } from '../../lib/song.js';
  import { hasText, lock, lyrics, applyAll } from '../../lib/songTools.js';
  import { HEBREW_RE, NIKUD_RE } from '../../lib/hebrew/nikud.js';
  import { left, leftIn, blocks, showSection, goStage, sub, snapVersion, waiting, pane, tools } from '../../lib/stage.js';
  import { t } from '../../lib/i18n.js';
  import SongTools from '../panel/SongTools.svelte';

  const hebrew = $derived(HEBREW_RE.test($lyrics)), vocalized = $derived(NIKUD_RE.test($lyrics));
  function seeNew() { pane.set('new'); tools.set(false); }
  const names = ids => $blocks.filter(b => ids.includes(b.id)).map(b => b.label).join(', ');
</script>

<h2>{$t('stWords')}</h2>
{#if !$hasText && $waiting}
  <ul class="s-todo"><li style="--d:var(--warn)"><div>{$t('suFresh')}</div>
    {#if $pane !== 'new'}<button class="s-ctl" onclick={seeNew}>{$t('wdShow')}</button>{/if}</li></ul>
{:else if !$hasText}
  <p class="s-note">{$t('wdNone')}</p>
  <div class="s-btns">
    <button class="s-ctl" onclick={() => goStage('idea')}>{$t('wdNoneBtn')}</button>
    <button class="s-ctl" onclick={() => sub.set('tags')}>{$t('sdTags')}</button>
  </div>
{:else}
  <h3>{$t('wdLeft')}</h3>
  <ul class="s-todo">
    {#if $waiting}
      <li style="--d:var(--warn)"><div>{$t('suFresh')}<small>{$t('wdFreshWhy')}</small></div>
        {#if $pane !== 'new'}<button class="s-ctl" onclick={seeNew}>{$t('wdShow')}</button>{/if}</li>
    {/if}
    {#if $left.long}
      <li style="--d:var(--err)"><div>{$t('wdLong', { n: $left.long })}<small>{names($leftIn.long)}. {$t('wdLongWhy')}</small></div>
        {#if $leftIn.long.length}<button class="s-ctl" onclick={() => showSection($leftIn.long[0])}>{$t('wdShow')}</button>{/if}</li>
    {/if}
    {#if $left.bare}
      <li style="--d:var(--warn)"><div>{$t('wdBare', { n: $left.bare })}<small>{names($leftIn.bare)}</small></div>
        <button class="s-ctl" onclick={() => applyAll('bare')} disabled={$lock}>{$t('wdNikud')}</button></li>
    {/if}
    {#if !$left.n}<li><div>{$t('wdOk')}<small>{$t(hebrew && $settings.autoNikud ? 'wdOkWhy' : 'wdOkWhyLat')}</small></div></li>{/if}
  </ul>
  <div class="wt" class:main={$left.n}><SongTools /></div>
  <h3>{$t('wdAll')}</h3>
  <div class="s-btns">
    {#if hebrew}
      <button class="s-ctl" onclick={() => applyAll('nikud')} disabled={$lock}>{$t('nikudAll')}</button>
      {#if vocalized}<button class="s-ctl" onclick={() => applyAll('fresh')} disabled={$lock} title={$t('nikudFreshWhy')}>{$t('nikudFresh')}</button>{/if}
      <button class="s-ctl" onclick={() => applyAll('latin')} disabled={$lock}>{$t('latinAll')}</button>
      <button class="s-ctl" onclick={() => applyAll('phonetic')} disabled={$lock}>{$t('phoneticAll')}</button>
    {/if}
    <button class="s-ctl" onclick={() => actions.toggleAllDir()}>{$t('toggleDir')}</button>
    <button class="s-ctl" onclick={snapVersion} title={$t('saveVersionTitle')}>{$t('saveVersion')}</button>
    <button class="s-ctl" onclick={() => sub.set('tags')}>{$t('sdTags')}</button>
  </div>
  {#if vocalized && hebrew}<p class="s-note">{$t('nikudFreshNote')}</p>{/if}
{/if}
