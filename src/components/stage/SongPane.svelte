<script>
  /** The song: its strip, and its words; or what Claude just wrote, until it is put in the song. */
  import { activeSectionId } from '../../lib/ui.js';
  import { genFail, isExtra, lyricRun, shown, mine, watching } from '../../lib/create.js';
  import { coverErr } from '../../lib/coverState.js';
  import { genErr } from '../../lib/genState.js';
  import { song } from '../../lib/song.js';
  import { cover, coverHere, coverFail, watching as watchingCover } from '../../lib/coverRun.js';
  import { parseLyrics } from '../../lib/lyricsParse.js';
  import { blocksOf } from '../../lib/strip.js';
  import { pane, fresh, waiting, blocks, showSection, landed, spot } from '../../lib/stage.js';
  import { lang, t } from '../../lib/i18n.js';
  import { get } from 'svelte/store';
  import { onDestroy } from 'svelte';
  import Editor from '../editor/Editor.svelte';
  import LyricsOut from '../panel/LyricsOut.svelte';
  import CoverOut from '../panel/CoverOut.svelte';
  import Icon from '../ui/Icon.svelte';
  import Strip from './Strip.svelte';

  watching.gen++; watchingCover.cover++;
  onDestroy(() => { watching.gen--; watchingCover.cover--; });
  const isNew = $derived($pane === 'new' && !!$fresh);
  const newBlocks = $derived(isNew ? blocksOf(parseLyrics($fresh === 'cover' ? $cover.lyrics : $shown), $lang) : []);
  const writing = $derived(!!$lyricRun || !!$coverHere);

  /* the place in the words: the first section on screen, because other widths break the lines elsewhere */
  let lyr = $state(null);
  const parts = () => [...lyr.querySelectorAll('article')];
  function mark() {
    const top = lyr.getBoundingClientRect().top, all = parts(), i = all.findIndex(x => x.getBoundingClientRect().bottom > top + 4);
    if (i >= 0) Object.assign(spot, { song: get(song).id, i, off: all[i].getBoundingClientRect().top - top });
  }
  $effect(() => {
    if (!lyr) return;
    const { song: id, i, off } = spot;
    const back = () => { const x = lyr && id === get(song).id && parts()[i]; if (x) lyr.scrollTop += x.getBoundingClientRect().top - lyr.getBoundingClientRect().top - off; };
    back(); requestAnimationFrame(back);               // (again when the sections have their real height)
  });
  /* entering a section closes the tools of the one before it: the section under the finger stays where it is */
  let held = null;
  $effect.pre(() => { const el = lyr?.querySelector(`[data-sec="${$activeSectionId}"]`); held = el && { el, top: el.getBoundingClientRect().top }; });
  $effect(() => { $activeSectionId; if (held?.el.isConnected && lyr) lyr.scrollTop += held.el.getBoundingClientRect().top - held.top; held = null; });
  let seen = get(song).id;
  $effect(() => { const id = $song.id; if (id !== seen) { seen = id; if (lyr) lyr.scrollTop = 0; } });
</script>

<section class="song">
  <div class="top">
    {#if isNew}{#if newBlocks.length}<Strip blocks={newBlocks} />{/if}
    {:else if $blocks.length}<Strip blocks={$blocks} sel={$activeSectionId} onpick={showSection} />{/if}
    {#if $genFail && !$mine && !isExtra($genFail.mode)}<div class="err" role="alert"><Icon name="alert" size={16} /><span>{$genFail.text}{#if $genFail.detail}<small dir="ltr">{$genFail.detail}</small>{/if}</span><button onclick={() => genErr.set(null)} title={$t('close')} aria-label={$t('close')}><Icon name="x" size={16} /></button></div>{/if}
    {#if $coverFail && !$coverHere}<div class="err" role="alert"><Icon name="alert" size={16} /><span>{$coverFail}</span><button onclick={() => coverErr.set('')} title={$t('close')} aria-label={$t('close')}><Icon name="x" size={16} /></button></div>{/if}
    {#if $fresh}
      <div class="sw">
        <button class:on={!isNew} aria-pressed={!isNew} onclick={() => pane.set('song')}>{$t('pnSong')}</button>
        <button class:on={isNew} aria-pressed={isNew} onclick={() => pane.set('new')}>{$t($fresh === 'cover' ? 'pnCover' : 'pnNew')}{#if $waiting && !isNew}<i></i>{/if}</button>
        {#if writing && !isNew}<em>{$t('stWriting')}</em>{/if}
      </div>
    {/if}
  </div>
  {#if isNew}
    <div class="fresh" tabindex="-1">{#if $fresh === 'cover'}<CoverOut onapplied={landed} />{:else}<LyricsOut onapplied={landed} />{/if}</div>
  {:else}
    <div class="lyr" bind:this={lyr} onscroll={mark}><Editor tools={false} /></div>
  {/if}
</section>

<style>
  .song { display: flex; flex-direction: column; min-width: 0; min-height: 0; background: var(--bg0); }
  .top { padding: 12px 18px 8px; display: flex; flex-direction: column; gap: 8px; flex-shrink: 0; }
  .top:empty { display: none; }
  .sw { display: flex; gap: 4px; align-items: center; }
  .sw button { height: 38px; padding: 0 14px; border-radius: var(--r2); font-size: 15px; font-weight: 600; color: var(--tx1); white-space: nowrap; }
  .sw button:hover { background: var(--bg2); }
  .sw .on, .sw .on:hover { background: var(--bg3); color: var(--tx0); }
  .sw i { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: var(--warn); margin-inline-start: 7px; vertical-align: 1px; }
  .sw em { margin-inline-start: auto; font-style: normal; font-size: 13px; color: var(--tx2); }
  .err { display: flex; gap: 8px; align-items: flex-start; padding: 9px 12px; border-radius: var(--r2); font-size: 15px; line-height: 1.45; color: var(--err); background: color-mix(in srgb, var(--err) 12%, transparent); }
  .err span { flex: 1; min-width: 0; }
  .err button { width: 38px; height: 38px; margin: -7px 0; margin-inline-end: -8px; display: grid; place-items: center; flex-shrink: 0; border-radius: var(--r2); }
  .err button:hover { background: color-mix(in srgb, var(--err) 18%, transparent); }
  .err small { display: block; font-size: 13px; opacity: .85; text-align: start; word-break: break-word; }
  .lyr { flex: 1; min-height: 0; overflow-y: auto; }
  .fresh { outline: none; flex: 1; min-height: 0; padding: 0 18px; display: flex; flex-direction: column; }
  @media (max-width: 1100px) { .top { padding: 10px 12px 7px; } .fresh { padding: 0 12px; } }
  @media (max-width: 768px) and (max-height: 520px) { .top > :global(.strip) { display: none; } .top { padding-block: 6px 4px; } }
  @media (max-width: 768px) { .sw button { height: 42px; } }
</style>
