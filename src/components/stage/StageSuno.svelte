<script>
  /** Stage 4, on the way out: the check, four tiles to copy, what to set in Suno, cover art. */
  import { song } from '../../lib/song.js';
  import { settings } from '../../lib/settings.js';
  import { view, previewOpen } from '../../lib/ui.js';
  import { pending, pendingAsk } from '../../lib/pending.js';
  import { mediaUrl } from '../../lib/media.js';
  import { estimateSeconds } from '../../lib/data/structures.js';
  import { styleBpm, mine, working, runExtra } from '../../lib/create.js';
  import { genState as g } from '../../lib/genState.js';
  import { outgoing as o, issueText, downloadCover, textOf } from '../../lib/send.js';
  import { blocks, sectionNamed, showSection, goStage } from '../../lib/stage.js';
  import { limitsOf } from '../../lib/suno.js';
  import { sectionLabel } from '../../lib/strip.js';
  import { lang, t } from '../../lib/i18n.js';
  import { TILES, copied, copyTile } from './tiles.js';
  import ArtOut from '../panel/ArtOut.svelte';

  const drawing = $derived($mine?.mode === 'cover');
  const bars = $derived($blocks.reduce((n, b) => n + b.bars, 0));
  const secs = $derived(bars && $blocks.every(b => b.bars || b.empty) ? estimateSeconds([{ bars }], '4/4', $styleBpm) : 0);
  const time = $derived(secs ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : '');
  const tune = $derived([$limitsOf($settings.sunoVersion).label, $song.voice && $t($song.voice.startsWith('m') ? 'suM' : 'suF'), time && $t('suAbout', { t: time })].filter(Boolean));
  const size = kind => {
    if (kind === 'lyrics') return $o.lyrics && $o.status !== 'empty' ? $t('suOf', { a: $o.lyrics.length, b: $o.lim.lyrics }) : $t('suEmpty');
    if (kind === 'style') return $o.style ? $t('suOf', { a: $o.style.length, b: $o.lim.style }) : $t('suEmpty');
    return ($song && textOf(kind)) || $t('suEmpty');
  };
  const isCopied = kind => !!$copied[kind] && $song && $copied[kind] === textOf(kind);
  const over = kind => (kind === 'lyrics' && $o.lyrLevel === 'over') || (kind === 'style' && $o.styLevel === 'over');
</script>

<h2>{$t('stSuno')}</h2>
<ul class="s-todo">
  {#if $pending}
    <li style="--d:var(--warn)"><div>{$t($pending.writing ? 'stWriting' : 'suFresh')}<small>{$t('suFreshWhy')}</small></div>
      <button class="s-ctl" onclick={() => pendingAsk.set({ kind: '', go: null })}>{$t('suChoose')}</button></li>
  {/if}
  <li style="--d:{$o.errs ? 'var(--err)' : $o.checked === 'warn' ? 'var(--warn)' : $o.checked === 'empty' ? 'var(--tx2)' : 'var(--ok)'}">
    <div>{$o.errs ? $t('suFix', { n: $o.errs }) : $o.checked === 'empty' ? $t('suNothing') : $o.issues.length ? $t('suNotes', { n: $o.issues.length }) : $t('suOk')}
      {#if $o.checked === 'empty'}<small>{$t('checkEmptyHint')}</small>{/if}</div></li>
  {#each $o.issues as i}
    {@const s = $song.sections.find(x => x.id === i.id) || (i.section ? sectionNamed(i.section) : null)}
    <li class="sub" style="--d:{i.level === 'err' ? 'var(--err)' : 'var(--warn)'}"><div class="iss">{$t && issueText({ ...i, section: i.section && sectionLabel(i.section, $lang) })}</div>
      {#if s}<button class="s-ctl" onclick={() => showSection(s.id)}>{$t('wdShow')}</button>{/if}</li>
  {/each}
</ul>

<div class="s-two">
  {#each TILES as [kind, name] (kind)}
    {@const done = isCopied(kind)}
    <button class="s-tile" class:done class:over={over(kind)} onclick={() => copyTile(kind)}>
      <b>{done ? $t('suCopied') + ' ' : ''}{$t(name)}</b><small dir="auto">{size(kind)}</small></button>
  {/each}
</div>
<button class="s-row" onclick={() => previewOpen.set(true)}><b>{$t('suView')}</b><span>{$t('suViewBtn')}</span></button>
<div class="s-row"><b>{$t('suTune')}</b><span>{tune.join(', ')}</span></div>
<button class="s-row" onclick={() => view.set('settings')}><b>{$t('suSetup')}</b><span>{$t('navSettings')}</span></button>

<button class="s-row" onclick={() => goStage('master')}><b>{$t('suAfter')}</b><span>{$t('stMaster')}</span></button>

<h3>{$t('suArt')}</h3>
{#if $song.coverPath}
  <div class="s-art"><img src={mediaUrl($song.coverPath)} alt="" /><button class="s-ctl" onclick={downloadCover}>{$t('coverDownload')}</button></div>
{/if}
{#if !$g.art || drawing}<div><button class="s-ctl" onclick={() => runExtra('cover')} disabled={$working && !drawing} title={$t('aiCoverTitle')}>{$t(drawing ? 'aiStop' : 'aiCoverTitleBtn')}</button></div>{/if}
<ArtOut />
