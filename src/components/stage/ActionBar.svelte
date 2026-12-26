<script>
  /** The one main button of a stage, always in the same place. It changes with what is needed now. */
  import { song } from '../../lib/song.js';
  import { busy, phase } from '../../lib/ai.js';
  import { isPhone, isFold } from '../../lib/ui.js';
  import { mine, working, lyricRun, run, stop } from '../../lib/create.js';
  import { coverStep } from '../../lib/coverState.js';
  import { genRun } from '../../lib/genState.js';
  import { coverHere, run as runCover, stop as stopCover } from '../../lib/coverRun.js';
  import { passBusy } from '../../lib/sectionPass.js';
  import { hasText, locked, lock, prepare, applyAll } from '../../lib/songTools.js';
  import { launch, outgoing } from '../../lib/send.js';
  import { settings } from '../../lib/settings.js';
  import { openDesk } from '../../lib/desk.js';
  import { mode, left, sheet, sub, tools, goStage, pane, waiting } from '../../lib/stage.js';
  import { t } from '../../lib/i18n.js';
  import { TILES, copied, copyTile, nextTile } from './tiles.js';
  import WriteLine from './WriteLine.svelte';

  let { stage } = $props();
  const writes = $derived(stage === 'idea' || stage === 'sound');
  const covering = $derived(writes && $mode === 'cover');
  const here = $derived(!!$lyricRun || !!$coverHere);
  /* something else is running, so the button waits: say what, with a way to stop it */
  const other = $derived(($genRun && !$mine) || ($coverStep && !$coverHere) ? $t('genBusyElse') : $mine && !$lyricRun ? $t($mine.mode === 'titles' ? 'abTitles' : 'abArt') : '');
  const halt = () => ($coverStep ? stopCover() : stop());
  const step = $derived($coverHere || $lyricRun?.step);
  const progress = $derived(step === 'fix' ? $t('fxBusy') : step === 'nikud' ? $t('aiNikud') + ($mine?.prog ? ' ' + $mine.prog : '')
    : $t($phase === 'writing' ? 'aiWriting' : $phase === 'fixing' ? 'aiFixing' : $phase === 'retry' ? 'aiRetry' : $phase === 'connecting' ? 'aiConnecting' : 'aiThinking'));
  /* the button under the keyboard focus gave its place to another one: the focus stays in the bar, or goes to the new words */
  let bar = $state(null), had = false, ran = false;
  const face = $derived([here, stage, !!other, $hasText, $pane, !!$left.n].join());
  $effect.pre(() => { face; had = !!bar?.contains(document.activeElement); });
  $effect(() => {
    face;
    if (had && document.activeElement === document.body) (ran && !here ? document.querySelector('.fresh') : bar?.querySelector('button:not(:disabled)'))?.focus({ preventScroll: true });
    ran = here;
  });
  const next = $derived(stage === 'suno' && $song && $copied && $outgoing ? nextTile() : null);
</script>

{#snippet wait()}<em>{other} <button class="stop" onclick={halt}>{$t('aiStop')}</button></em>{/snippet}

<div class="act" bind:this={bar}>
  {#if stage === 'master'}
    <button class="pri or" onclick={openDesk} disabled={!$settings.deskUrl}>{$t('maOpen')}</button>
  {:else if here && stage !== 'suno'}
    <button class="pri" onclick={halt}>{$t('aiStop')}</button>
    <em class="prog"><span class="spin"></span>{progress}</em>
  {:else if covering}
    <button class="pri" onclick={runCover} disabled={$busy || !!other}>{$t('cvRun')}</button>
    {#if other}{@render wait()}{:else if !$isPhone}<button class="line" onclick={() => sheet.set('write')} title={$t('wrTitle')}><WriteLine /></button>{/if}
  {:else if writes}
    <button class="pri" onclick={() => run('song')} disabled={$working || !!other}>{$t('aiWriteSong')}</button>
    {#if other}{@render wait()}
    {:else if stage === 'idea'}<button class="qt" onclick={() => run('wild')} disabled={$working}>{$t('aiWild')}</button>
    {:else if !$isPhone}<button class="line" onclick={() => sheet.set('write')} title={$t('wrTitle')}><WriteLine /></button>{/if}
  {:else if stage === 'words'}
    {#if $passBusy === 'fix'}<button class="pri" disabled>{$t('fxBusy')}</button><em class="prog"><span class="spin"></span></em>
    {:else if $pane === 'new' && $waiting}<em>{$t('wdFreshNote')}</em>
    {:else if !$hasText && $waiting}<button class="pri" onclick={() => { pane.set('new'); tools.set(false); }}>{$t('wdSeeNew')}</button>
    {:else if !$hasText}<button class="pri" onclick={() => goStage('idea')}>{$t('wdNoneBtn')}</button>
    {:else if $left.n}
      <button class="pri" onclick={() => { pane.set('song'); prepare(); }} disabled={$locked} title={$t('fxTitle')}>{$t('wdPrepare')}</button>
      {#if $left.bare && !$isPhone}<button class="qt" onclick={() => applyAll('nikud')} disabled={$lock}>{$t('nikudAll')}</button>{/if}
    {:else}<button class="pri or" onclick={() => goStage('suno')}>{$t('wdToSuno')}</button>{/if}
    {#if $isPhone && $hasText && !$waiting && $pane !== 'new' && !$tools && !$sub}<button class="qt" onclick={() => copyTile('lyrics')}>{$t('wdCopy')}</button>{/if}
    {#if $isPhone}<button class="qt" onclick={() => ($tools || $sub ? goStage('words') : tools.set(true))}>{$t($tools || $sub ? 'wdBack' : 'wdTools')}</button>{/if}
  {:else if !$isPhone && !$isFold}
    <em>{$t('suNote')}</em>
  {:else if next}
    <button class="pri" onclick={() => copyTile(next[0])}>{$t('suCopy', { x: $t(next[1]) })}</button>
    <button class="qt" onclick={launch}>{$t('suOpen')}</button>
  {:else}
    <button class="pri or" onclick={launch}>{$t('suOpen')}</button>
  {/if}
</div>

<style>
  .act { display: flex; align-items: center; gap: 12px; padding: 9px 18px; border-top: 1px solid var(--line); background: var(--bg1); flex-shrink: 0; min-width: 0; }
  .pri { height: 48px; padding: 0 26px; border-radius: var(--r2); background: var(--tx0); color: var(--bg0); font-size: 16px; font-weight: 700; white-space: nowrap; flex-shrink: 0; }
  .pri:hover:not(:disabled) { background: var(--accent-2); }
  .pri.or { background: var(--suno); color: var(--on-suno); }
  .pri.or:hover { filter: brightness(1.07); }
  .qt { height: 48px; padding: 0 12px; border-radius: var(--r2); font-size: 15px; font-weight: 600; color: var(--tx1); white-space: nowrap; }
  .qt:hover:not(:disabled) { background: var(--bg2); color: var(--tx0); }
  .line { min-width: 0; min-height: 44px; font-size: 13px; color: var(--tx2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: start; }
  .line:hover { color: var(--tx0); text-decoration: underline; text-underline-offset: 4px; }
  em { font-style: normal; font-size: 13px; line-height: 1.4; color: var(--tx2); min-width: 0; }
  .stop { min-height: 40px; padding: 0 4px; font-size: 15px; font-weight: 600; color: var(--tx0); text-decoration: underline; text-underline-offset: 4px; }
  .prog { display: flex; align-items: center; gap: 9px; font-size: 15px; color: var(--tx1); }
  .spin { width: 14px; height: 14px; flex-shrink: 0; border-radius: 50%; border: 2px solid var(--tx1); border-top-color: transparent; animation: spin .8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  @media (max-width: 1100px) { .act { padding: 8px 12px; gap: 8px; } }
  @media (max-width: 768px) { .pri { flex: 1 1 auto; padding: 0 16px; } .prog { flex: 1; } }
</style>
