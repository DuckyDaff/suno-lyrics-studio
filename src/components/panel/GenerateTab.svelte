<script>
  import { onDestroy } from 'svelte';
  import { genState as g, genRun } from '../../lib/genState.js';
  import { settings } from '../../lib/settings.js';
  import { t } from '../../lib/i18n.js';
  import { FORM_GROUPS } from '../../lib/data/forms.js';
  import { LANGS } from '../../lib/data/languages.js';
  import { RHYMES, mine, working, genFail, styleBpm, watching, buildFields, run, runExtra, stop, swapPrev, resetAll } from '../../lib/create.js';
  import Button from '../ui/Button.svelte';
  import Icon from '../ui/Icon.svelte';
  import ArtistBar from './ArtistBar.svelte';
  import IdeaBox from './IdeaBox.svelte';
  import StyleBox from './StyleBox.svelte';
  import StructureBuilder from './StructureBuilder.svelte';
  import MixBox from './MixBox.svelte';
  import WriteOptions from './WriteOptions.svelte';
  import TitlesOut from './TitlesOut.svelte';
  import ArtOut from './ArtOut.svelte';
  import LyricsOut from './LyricsOut.svelte';

  let { wide = false } = $props();
  watching.gen++;
  onDestroy(() => watching.gen--);
  /* wide layout: no empty result column; the brief takes the room until there is a result */
  const hasResult = $derived(!!($g.output || $g.titles || $g.art || $mine || $genFail));
</script>

<div class="tab" class:wide={wide} class:solo={wide && !hasResult}>
  <section class="brief">
    <ArtistBar />
    <IdeaBox />

    <div class="grid">
      <label class="f"><span>{$t('aiForm')}</span>
        <select class="field" bind:value={$g.form}>{#each FORM_GROUPS as fg}<optgroup label={$settings.lang === 'he' ? fg.he : fg.en}>{#each fg.items as f}<option value={f}>{f}</option>{/each}</optgroup>{/each}</select></label>
      <label class="f"><span>{$t('aiLang')}</span>
        <select class="field" bind:value={$g.language}>{#each LANGS as l}<option value={l}>{l}</option>{/each}</select></label>
      <label class="f"><span>{$t('aiRhyme')}</span>
        <select class="field" bind:value={$g.rhyme}>{#each RHYMES as r}<option value={r}>{r}</option>{/each}</select></label>
      <label class="f"><span>{$t('aiLength')}</span>
        <select class="field" bind:value={$g.length}>
          <option value="short">{$t('aiShort')}</option><option value="normal">{$t('aiNormal')}</option><option value="long">{$t('aiLong')}</option>
        </select></label>
    </div>

    <StyleBox {buildFields} />

    <div class="lyrHd"><span class="emj">📝</span> {$t('aiLyricsBox')}</div>
    <input class="field" bind:value={$g.persona} placeholder={$t('aiPersonaPh')} />
    <input class="field" bind:value={$g.extra} placeholder={$t('aiExtraPh')} />

    <StructureBuilder styleBpm={$styleBpm} />

    <MixBox />

    <WriteOptions />

    <div class="actions">
      <Button variant="primary" icon={$mine ? 'x' : 'sparkles'} size="lg" onclick={() => run('song')} disabled={$working && !$mine}>{$mine ? $t('aiStop') : $t('aiWriteSong')}</Button>
      <Button icon="dice" onclick={() => run('wild')} disabled={$working}>{$t('aiWild')}</Button>
      <Button variant="ghost" icon="pen" onclick={() => runExtra('titles')} disabled={$working}>{$t('aiTitles')}</Button>
      <Button variant="ghost" onclick={() => runExtra('cover')} disabled={$working} title={$t('aiCoverTitle')}><span class="emj">🎨</span> {$t('aiCover')}</Button>
      <span class="grow"></span>
      <Button variant="ghost" onclick={resetAll} disabled={$working} title={$t('resetTitleCreate')}><span class="emj">↺</span> {$t('reset')}</Button>
    </div>
    {#if $g.prev && !$g.output && !$mine}<p class="faint small"><button class="linkBtn" title={$t('aiPrevTitle')} onclick={swapPrev}><span class="emj">↩</span> {$t('aiPrevBack')}</button></p>{/if}
    {#if $genRun && !$mine}<p class="faint small">{$t('genBusyElse')} <button class="linkBtn" onclick={stop}>{$t('aiStop')}</button></p>{/if}
  </section>

  <div class="result">
  {#if $genFail}
    <div class="err"><Icon name="alert" size={14} /> <span>{$genFail.text}{#if $genFail.detail}<span class="detail mono">{$genFail.detail}</span>{/if}</span></div>
  {/if}

  <TitlesOut />
  <ArtOut />

  <LyricsOut />
  </div>
</div>

<style>
  .tab { padding: 14px 14px 28px; display: flex; flex-direction: column; gap: 14px; }
  .tab.wide { display: grid; grid-template-columns: minmax(0, 1fr) minmax(300px, 380px); gap: 22px; align-items: start; padding: 18px 22px 32px; max-width: 1500px; margin: 0 auto; }
  .tab.wide.solo { grid-template-columns: minmax(0, 920px); justify-content: center; }
  .tab.wide.solo .result { display: none; }
  .tab.wide .grid { grid-template-columns: repeat(4, 1fr); }
  .tab.wide .result { position: sticky; top: 14px; display: flex; flex-direction: column; gap: 10px; }
  .result:empty { display: none; }
  .brief { display: flex; flex-direction: column; gap: 8px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .f { display: flex; flex-direction: column; gap: 3px; font-size: var(--fs-2xs); font-weight: 600; color: var(--tx2); }
  .f select { padding: 7px 8px; font-size: var(--fs-xs); }
  .lyrHd { margin-top: 6px; font-size: var(--fs-sm); font-weight: 800; color: var(--tx0); padding-bottom: 2px; border-bottom: 1px solid var(--line); }
  .linkBtn { font-size: var(--fs-xs); font-weight: 700; color: var(--accent); white-space: nowrap; }
  .actions { display: flex; flex-wrap: wrap; gap: 6px; }
  .grow { flex: 1; }
  .err { display: flex; align-items: center; gap: 6px; color: var(--err); font-size: var(--fs-sm); background: color-mix(in srgb, var(--err) 10%, transparent); border: 1px solid color-mix(in srgb, var(--err) 30%, transparent); border-radius: var(--r2); padding: 8px 10px; line-height: 1.4; }
  .err .detail { display: block; margin-top: 3px; font-size: var(--fs-2xs); opacity: .75; direction: ltr; text-align: start; word-break: break-word; }
  .small { font-size: var(--fs-xs); line-height: 1.5; }
</style>
