<script>
  /** The path of a song: every stage says where it stands, and one orange button sends to Suno. On a phone: the bottom bar. */
  import { view, isPhone } from '../../lib/ui.js';
  import { STAGES, stage, says, goStage } from '../../lib/stage.js';
  import { launch } from '../../lib/send.js';
  import { t } from '../../lib/i18n.js';

  const NAMES = { idea: 'stIdea', sound: 'stSound', words: 'stWords', suno: 'stSuno', master: 'stMaster' };
  const home = $derived(['songs', 'kid', 'translate'].includes($view));
  const at = $derived($view === 'editor' ? $stage : '');
  const toggleHome = () => view.set(home && !$isPhone ? 'editor' : 'songs');
</script>

<nav class={$isPhone ? 'nav' : 'path'} aria-label={$t('stNav')}>
  <button class="home" class:on={home} aria-current={home ? 'page' : undefined} onclick={toggleHome}>{$t('stHome')}</button>
  {#each STAGES as k (k)}
    <button class="st-{k}" class:on={at === k} aria-current={at === k ? 'step' : undefined} onclick={() => goStage(k)}>
      <b>{$t(NAMES[k])}{#if $says[k].dot}<i title={$t('stDot')}></i><span class="sr-only">, {$t('stDot')}</span>{/if}</b>
      {#if !$isPhone}{#if $says[k].parts.length === 1}<span class="val" dir="auto">{$says[k].parts[0]}</span>{:else}<span class="val">{#each $says[k].parts as p, i}{#if i}{', '}{/if}<bdi>{p}</bdi>{/each}</span>{/if}{/if}
    </button>
  {/each}
  {#if !$isPhone}<button class="go" onclick={launch} title={$t('launchTitle')}>{$t('stSend')}</button>{/if}
</nav>

<style>
  .path { display: flex; background: var(--bg1); border-block: 1px solid var(--line); min-width: 0; }
  .path > button { flex: 1; min-width: 0; text-align: start; padding: 6px 16px; border-inline-end: 1px solid var(--line); line-height: 1.35; overflow: hidden; display: flex; flex-direction: column; justify-content: center; }
  .path > button:not(.go):not(.on):hover { background: var(--bg2); }
  b { font-size: 15px; font-weight: 700; white-space: nowrap; }
  .val { display: block; font-size: 13px; color: var(--tx2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
  :global([dir="rtl"]) .val { text-align: right; }
  :global([dir="ltr"]:root) .val { text-align: left; }
  .path > .home { flex: none; width: 92px; align-items: center; text-align: center; font-weight: 700; font-size: 15px; }
  .path > .on, .path > .on:hover, .nav > .on { background: var(--tx0); color: var(--bg0); }
  .on .val { color: inherit; opacity: .82; }
  i { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: var(--warn); margin-inline-start: 6px; vertical-align: 1px; }
  .on i { background: var(--dot-on); }
  .path > .go { flex: none; align-self: center; align-items: center; margin: 0 14px; height: 44px; padding: 0 20px; border: 0; border-radius: var(--r2); background: var(--suno); color: var(--on-suno); font-size: 15px; font-weight: 700; white-space: nowrap; }
  .path > .go:hover { filter: brightness(1.07); }
  .nav { display: grid; grid-template-columns: repeat(6, 1fr); background: var(--bg1); border-top: 1px solid var(--line); padding-bottom: env(safe-area-inset-bottom, 0px); }
  .nav > button { min-width: 0; color: var(--tx1); font-size: 14px; font-weight: 600; }
  .nav b { font-size: 14px; font-weight: 600; }
  @media (max-width: 1100px) { .path > button { padding: 5px 11px; } .path > .home { width: 70px; } .path > .go { margin: 0 9px; padding: 0 14px; } }
</style>
