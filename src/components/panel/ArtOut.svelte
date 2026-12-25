<script>
  /** Art direction for the cover picture: prompts to copy, and making the picture in the local ComfyUI. */
  import { genState as g, setGen } from '../../lib/genState.js';
  import { phase } from '../../lib/ai.js';
  import { mine, working, art, COVER_ROWS, copyPart, saveArt, runExtra } from '../../lib/create.js';
  import { t } from '../../lib/i18n.js';
  import Button from '../ui/Button.svelte';
  import Icon from '../ui/Icon.svelte';
  import CoverGen from './CoverGen.svelte';
  const running = $derived($mine?.mode === 'cover');
</script>

{#if $g.art || running}
  <section class="out">
    <div class="hd">
      <span class="lbl">{$t('aiCover')} {#if running}<span class="ph">{$phase === 'writing' ? $t('aiWriting') : $t('aiThinking')}</span><span class="dots">●●●</span>{/if}</span>
      <Button size="sm" variant="ghost" icon="x" title={$t('clear')} onclick={() => setGen({ art: '' })} disabled={running} />
    </div>
    {#if !running && $art.main}
      <div class="cover">
        {#each COVER_ROWS as [k, lbl]}
          {#if $art[k]}
            <div class="cv" class:main={k === 'main'}>
              <div class="cvhd"><span class="lbl">{$t(lbl)}</span><button class="cpy" onclick={() => copyPart($art[k])}><Icon name="copy" size={13} /> {$t('copy')}</button></div>
              <pre class="cvtext" dir={k === 'text' ? 'auto' : 'ltr'}>{$art[k]}</pre>
            </div>
          {/if}
        {/each}
        <CoverGen cover={$art} />
        <p class="faint small">{$t('aiCoverHint')}</p>
      </div>
    {:else}<pre class="box" dir="ltr">{$g.art}</pre>{/if}
    {#if !$working}
      <div class="apply">
        <Button variant="primary" icon="check" onclick={saveArt}>{$t('aiCoverSave')}</Button>
        <Button variant="ghost" icon="copy" onclick={() => copyPart($art.main || '')}>{$t('aiCoverCopyMain')}</Button>
        <Button variant="ghost" icon="undo" onclick={() => runExtra('cover')}>{$t('aiAgain')}</Button>
      </div>
    {/if}
  </section>
{/if}

<style>
  .out { display: flex; flex-direction: column; gap: 8px; border-top: 1px solid var(--line); padding-top: 12px; }
  :global(.tab.wide) .out { border-top: none; padding-top: 0; }
  .hd { display: flex; align-items: center; gap: 8px; }
  .lbl { flex: 1; font-size: var(--fs-sm); font-weight: 700; color: var(--tx1); }
  .ph { font-weight: 500; color: var(--accent); margin-inline-start: 6px; font-size: var(--fs-xs); }
  .dots { color: var(--accent); font-size: 8px; letter-spacing: 2px; animation: pulse 1s infinite; }
  @keyframes pulse { 50% { opacity: .3; } }
  .box { background: var(--bg2); border: 1px solid var(--line); border-radius: var(--r2); padding: 12px 14px; font-family: var(--font-ui); font-size: var(--fs-md); line-height: 1.7; white-space: pre-wrap; word-break: break-word; max-height: 50vh; overflow: auto; min-height: 60px; }
  :global(.tab.wide) .box { font-size: var(--fs-sm); max-height: calc(100dvh - var(--top-h) - var(--export-h) - 150px); }
  .cover { display: flex; flex-direction: column; gap: 8px; }
  .cv { border: 1px solid var(--line); border-radius: var(--r2); background: var(--bg2); padding: 8px 10px; display: flex; flex-direction: column; gap: 4px; }
  .cv.main { border-color: var(--accent-bd); background: var(--accent-bg); }
  .cvhd { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .cvhd .lbl { font-size: var(--fs-xs); font-weight: 700; color: var(--tx1); }
  .cpy { display: inline-flex; align-items: center; gap: 4px; font-size: var(--fs-xs); font-weight: 700; color: var(--accent); padding: 3px 8px; border-radius: var(--pill); background: var(--bg1); border: 1px solid var(--line); }
  .cpy:hover { border-color: var(--accent); }
  .cvtext { font-family: var(--font-ui); font-size: var(--fs-sm); line-height: 1.55; white-space: pre-wrap; word-break: break-word; text-align: start; }
  .small { font-size: var(--fs-xs); line-height: 1.5; }
  .apply { display: flex; flex-wrap: wrap; gap: 6px; }
</style>
