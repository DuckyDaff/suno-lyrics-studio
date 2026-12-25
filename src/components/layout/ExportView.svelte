<script>
  import { song } from '../../lib/song.js';
  import { ownHeader, SUNO_CREATE_URL } from '../../lib/suno.js';
  import { lang, design, t } from '../../lib/i18n.js';
  import { previewOpen, view } from '../../lib/ui.js';
  import { sectionLabel } from '../../lib/strip.js';
  import { sectionColor } from '../../lib/sections.js';
  import { pending, pendingAsk } from '../../lib/pending.js';
  import { mediaUrl } from '../../lib/media.js';
  import { outgoing as o, issueText, copy, launch, downloadCover } from '../../lib/send.js';
  import Button from '../ui/Button.svelte';

  let { modal = false } = $props();
</script>

<div class="view">
  <header>
    <h2>{$t('exportTitle')}</h2>
    {#if modal}<Button variant="ghost" icon="x" title={$t('close')} onclick={() => previewOpen.set(false)} />{/if}
  </header>

  {#if $pending}
    <button class="fresh" onclick={() => pendingAsk.set({ kind: '', go: null })}>⚠ {$t($pending.writing ? 'pdBarWriting' : 'pdBar')}</button>
  {/if}

  <section class="block check {$o.checked}">
    <div class="hd">
      <span class="lbl">{$t('checkTitle')}</span>
      <span class="badge {$o.checked}">{$o.checked === 'ok' ? '✓ ' + $t('checkOk') : $o.checked === 'empty' ? $t('statusEmpty') : `${$o.errs} ${$t('checkErrs')} · ${$o.warns} ${$t('checkWarns')}`}</span>
    </div>
    {#if $o.issues.length}
      <ul class="issues">
        {#each $o.issues as i}<li class={i.level}>{i.level === 'err' ? '✖' : '⚠'} {$t && issueText({ ...i, section: i.section && sectionLabel(i.section, $lang) })}</li>{/each}
      </ul>
    {:else}<p class="faint small">{$t($o.checked === 'empty' ? 'checkEmptyHint' : 'checkOkHint')}</p>{/if}
  </section>

  <section class="block">
    <div class="hd">
      <span class="lbl">{$t('step1')}</span>
      <span class="counter {$o.styLevel === 'ok' ? '' : $o.styLevel}">{$o.style.length} / {$o.lim.style}</span>
    </div>
    <pre class="box style">{$o.style || $t('emptyPreview')}</pre>
    <Button icon="copy" size="lg" onclick={() => copy('style')}>{$t('copyStyle')}</Button>
  </section>

  <section class="block">
    <div class="hd">
      <span class="lbl">{$t('step2')}</span>
      <span class="counter {$o.lyrLevel === 'ok' ? '' : $o.lyrLevel}">{$o.lyrics.length} / {$o.lim.lyrics}</span>
    </div>
    <div class="box lyrics" dir="auto">
      {#if !$o.lyrics}<span class="faint">{$t('emptyPreview')}</span>{/if}
      {#each $song.sections as sec}
        {@const text = (sec.text || '').trim()}
        {#if !ownHeader(text)}<span class="tag" style="color:{sectionColor(sec.name)}">[{sec.name}]</span>{/if}
        <span class="txt" dir={sec.dir}>{text}</span>
      {/each}
    </div>
    <Button icon="copy" size="lg" onclick={() => copy('lyrics')}>{$t('copyLyrics')}</Button>
    {#if $design === 'new'}<Button variant="ghost" icon="copy" size="lg" onclick={() => copy('all')}>{$t('copyAll')}</Button>{/if}
  </section>

  {#if $song.coverPath}
    <section class="block">
      <span class="lbl">{$t('coverLabel')}</span>
      <div class="coverRow"><img class="coverImg" src={mediaUrl($song.coverPath)} alt="" /><Button size="sm" onclick={downloadCover}>⬇ {$t('coverDownload')}</Button></div>
    </section>
  {/if}

  <section class="block">
    <span class="lbl">{$t('step3')}</span>
    <Button variant="suno" icon="send" size="lg" onclick={launch}>⚡ {$t('launch')}</Button>
    <p class="faint small">{$t('launchExplain')} <button class="link" onclick={() => { previewOpen.set(false); view.set('settings'); }}>{$t('launchSetup')}</button></p>
    <Button variant="ghost" icon="external" size="sm" href={SUNO_CREATE_URL} target="_blank">{$t('openSuno')}</Button>
  </section>
</div>

<style>
  .view { padding: 18px 16px 28px; display: flex; flex-direction: column; gap: 18px; max-width: 760px; margin: 0 auto; }
  header { display: flex; align-items: center; justify-content: space-between; }
  h2 { font-size: var(--fs-lg); }
  .block { display: flex; flex-direction: column; gap: 8px; }
  .hd { display: flex; justify-content: space-between; align-items: baseline; }
  .lbl { font-size: var(--fs-sm); font-weight: 600; color: var(--tx1); }
  .box {
    background: var(--bg2); border: 1px solid var(--line); border-radius: var(--r2);
    padding: 12px 14px; font-family: var(--font-mono); font-size: var(--fs-sm); line-height: 1.7;
    white-space: pre-wrap; word-break: break-word; max-height: 40vh; overflow: auto;
  }
  .style { min-height: 44px; direction: ltr; text-align: left; }
  .lyrics { display: flex; flex-direction: column; gap: 2px; font-family: var(--font-ui); font-size: var(--fs-md); }
  .tag { font-family: var(--font-mono); font-size: var(--fs-xs); font-weight: 700; margin-top: 8px; direction: ltr; }
  .tag:first-child { margin-top: 0; }
  .txt { white-space: pre-wrap; }
  .small { font-size: var(--fs-xs); line-height: 1.5; }
  .link { color: var(--accent); font-weight: 700; font-size: var(--fs-xs); text-decoration: underline; }
  .coverRow { display: flex; align-items: center; gap: 12px; }
  .coverImg { width: 120px; height: 120px; object-fit: cover; border-radius: var(--r2); border: 1px solid var(--line); }
  .badge { font-size: var(--fs-xs); font-weight: 700; padding: 3px 9px; border-radius: var(--pill); }
  .fresh { text-align: start; padding: 10px 12px; border-radius: var(--r2); font-size: var(--fs-sm); font-weight: 700; color: var(--warn); background: color-mix(in srgb, var(--warn) 12%, transparent); border: 1px solid color-mix(in srgb, var(--warn) 40%, transparent); }
  .badge.empty { color: var(--tx1); background: var(--bg2); }
  .badge.ok { color: var(--ok); background: color-mix(in srgb, var(--ok) 12%, transparent); }
  .badge.warn { color: var(--warn); background: color-mix(in srgb, var(--warn) 12%, transparent); }
  .badge.over { color: var(--err); background: color-mix(in srgb, var(--err) 12%, transparent); }
  .issues { list-style: none; display: flex; flex-direction: column; gap: 4px; font-size: var(--fs-sm); padding: 8px 12px; border-radius: var(--r2); background: var(--bg2); border: 1px solid var(--line); }
  .issues .err { color: var(--err); }
  .issues .warn { color: var(--warn); }
</style>
