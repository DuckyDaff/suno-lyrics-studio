<script>
  /** Hebrew → English: what the song is about, and the English next to the Hebrew, line by line. */
  import { onDestroy, tick, untrack } from 'svelte';
  import { songList } from '../../lib/songs.js';
  import { busy, phase } from '../../lib/ai.js';
  import { trState as c, trStep, trErr, trSource, translation, otherSong, changed, line, setTr, chooseTab, setWords, chooseSong, toSrc, setAbout, run, stop, swapPrev, openTranslate, openLine, closeLine, setLine, moreWays, copyEnglish, openAsSong } from '../../lib/translate.js';
  import { autoTitle } from '../../lib/launch.js';
  import { sectionColor } from '../../lib/sections.js';
  import { sectionLabel } from '../../lib/strip.js';
  import { lang, t } from '../../lib/i18n.js';
  import Button from '../ui/Button.svelte';
  import Icon from '../ui/Icon.svelte';

  openTranslate();
  onDestroy(closeLine);
  const nameOf = s => s.title || autoTitle(s) || $t('untitled');
  const has = $derived(!!$c.src && ($translation.any || $trStep === 'write'));
  /* the form folds away once there is something to read */
  let form = $state(!$trStep && $changed);
  const open = $derived(form || (!$trStep && !$c.src));
  /* it ended with nothing new: the form says what was asked for */
  let was = $trStep;
  $effect(() => { const now = $trStep; if (was && !now && untrack(() => $changed)) form = true; was = now; });
  /* a translation of another song has no place under the form of this one */
  const show = $derived(!(open && $otherSong));
  let out = $state(null), ask = $state('');
  async function go() {
    const on = !!$trStep;
    if (!open) toSrc();                      // "again" is about the song on screen
    run();
    if (on || !$trStep) return;
    form = false; await tick();
    out?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  function back() { toSrc(); form = false; }
  function pick(n) { ask = ''; openLine(n); }
  const doing = $derived($trStep === 'about' ? $t('trReading') : $trStep === 'check' ? $t('trChecking') : $phase === 'writing' ? $t('trWriting') : $phase === 'fixing' ? $t('trFilling') : $phase === 'retry' ? $t('aiRetry') : $t('trThinking'));
</script>

<div class="page tr">
  <h1>{$t('trTitle')}</h1>

  {#if open}
    <div class="form">
      <p class="lead">{$t('trLead')}</p>
      <div class="s-seg">
        <button class:on={$c.source === 'library'} aria-pressed={$c.source === 'library'} onclick={() => chooseTab('library')}>{$t('trMine')}</button>
        <button class:on={$c.source === 'paste'} aria-pressed={$c.source === 'paste'} onclick={() => chooseTab('paste')}>{$t('trPaste')}</button>
      </div>
      {#if $c.source === 'library'}
        <select class="field" value={$trSource ? $c.songId : ''} onchange={e => chooseSong(e.target.value)} aria-label={$t('trPick')}>
          <option value="">{$t('trPick')}</option>
          {#each $songList as s (s.id)}<option value={s.id}>{nameOf(s)}</option>{/each}
        </select>
      {:else}
        <input class="field" placeholder={$t('trPasteTitle')} aria-label={$t('trPasteTitle')} value={$c.title} oninput={e => setTr({ title: e.target.value })} />
        <textarea class="field" rows="8" placeholder={$t('trPasteWords')} aria-label={$t('trPasteWords')} value={$c.lyrics} oninput={e => setWords(e.target.value)} dir={$c.lyrics ? 'auto' : undefined}></textarea>
      {/if}
      <div class="how">
        <div class="s-seg">
          {#each ['sing', 'close'] as h (h)}<button class:on={$c.how === h} aria-pressed={$c.how === h} onclick={() => setTr({ how: h })}>{$t(h === 'sing' ? 'trSing' : 'trClose')}</button>{/each}
        </div>
        <p class="small">{$t($c.how === 'close' ? 'trCloseWhy' : 'trSingWhy')}</p>
      </div>
      <label class="s-fld"><span>{$t('trNotes')}</span><textarea class="field" rows="2" placeholder={$t('trNotesPh')} value={$c.notes} oninput={e => setTr({ notes: e.target.value })}></textarea></label>
    </div>
  {:else}
    <button class="s-row" onclick={() => { toSrc(); form = true; }} disabled={!!$trStep}><b dir="auto">{$c.src?.title || $t('untitled')}</b><span>{$t($c.src?.how === 'close' ? 'trClose' : 'trSing')}{', '}{$t('trChange')}</span></button>
  {/if}

  {#if $trErr}<div class="err" role="alert"><Icon name="alert" size={16} /><span>{$trErr}</span></div>{/if}

  <div class="out" bind:this={out}>
    {#if show && $c.src && ($c.about || $c.aboutFor || $trStep === 'about')}
      <section class="about">
        <h2>{$t('trAbout')}</h2>
        {#if $trStep}<p class="txt" dir="auto">{$c.about || '…'}</p>
        {:else}
          <textarea class="field txt" rows="5" dir="auto" aria-label={$t('trAbout')} value={$c.about} oninput={e => setAbout(e.target.value)}></textarea>
          <p class="small">{$t('trAboutHint')}</p>
        {/if}
      </section>
    {/if}

    {#if has && show}
      <section class="words">
        {#if $translation.title}<h2 class="name" dir="ltr" lang="en">{$translation.title}</h2>{/if}
        {#if !$trStep}<p class="small">{$t($translation.left ? 'trLeft' : 'trTap', { n: $translation.left })}</p>{/if}
        {#each $translation.secs as s, i (i)}
          <div class="sec" style="--c:{sectionColor(s.name)}">
            <h3>{sectionLabel(s.name, $lang)}</h3>
            {#if s.again}<p class="small same">{$t('trSame')}</p>
            {:else}
              {#each s.items as x, k (k)}
                {#if x.n}
                  <button class="ln" class:on={$line?.n === x.n} aria-expanded={$line?.n === x.n} disabled={!!$trStep} onclick={() => pick(x.n)}>
                    <span class="he" dir="rtl" lang="he">{x.t}</span><span class="en" class:none={!x.en} dir="ltr" lang="en">{x.en || '…'}</span>
                  </button>
                  {#each x.notes as note, j (j)}<p class="note" dir="auto">{note}</p>{/each}
                  {#if $line?.n === x.n}
                    <div class="ed">
                      <input class="field" dir="ltr" lang="en" aria-label={$t('trEdit')} value={x.en} onchange={e => { setLine(x.n, e.target.value); e.target.value = $translation.secs[i].items[k].en; }} />
                      <form class="ask" onsubmit={e => { e.preventDefault(); moreWays(ask); }}>
                        <input class="field" dir={ask ? 'auto' : undefined} placeholder={$t('trAskPh')} aria-label={$t('trAskPh')} bind:value={ask} />
                        <Button type="submit" disabled={$line.busy || $busy}>{$t($line.busy ? 'trLooking' : 'trMore')}</Button>
                      </form>
                      {#each $line.list as o, j (j)}
                        <button class="alt" class:on={o.en === x.en} aria-pressed={o.en === x.en} onclick={() => setLine(x.n, o.en)}><span dir="ltr" lang="en">{o.en}</span><small dir="auto">{o.why}</small></button>
                      {/each}
                      {#if $line.err}<p class="small bad" role="alert">{$line.err}</p>{/if}
                      {#if x.mine}<button class="s-txt" onclick={() => setLine(x.n, '')}>{$t('trUndoLine')}</button>{/if}
                    </div>
                  {/if}
                {:else if x.t}<p class="tag mono" dir="ltr">{x.t}</p>
                {:else}<div class="gap"></div>{/if}
              {:else}<p class="small same">{$t('spMusic')}</p>{/each}
            {/if}
          </div>
        {/each}
      </section>
    {/if}
  </div>

  <div class="bar">
    {#if $trStep}
      <Button variant="primary" onclick={stop}>{$t('aiStop')}</Button><em role="status"><span class="spin"></span>{doing}</em>
    {:else if has && !open}
      <Button variant="primary" onclick={openAsSong}>{$t('trOpen')}</Button>
      <Button variant="ghost" onclick={copyEnglish}>{$t('trCopy')}</Button>
      <Button variant="ghost" onclick={go} disabled={$busy}>{$t('trAgain')}</Button>
      {#if $c.prev}<Button variant="ghost" onclick={swapPrev} title={$t('aiPrevTitle')}>{$t('trPrev')}</Button>{/if}
    {:else}
      <Button variant="primary" onclick={go} disabled={$busy}>{$t('trGo')}</Button>
      {#if $c.src && has}<Button variant="ghost" onclick={back}>{$otherSong ? $t('trBackTo', { t: $c.src.title || $t('untitled') }) : $t('trBack')}</Button>{/if}
    {/if}
  </div>
</div>

<style>
  .page { max-width: 820px; margin: 0 auto; padding: 24px 20px 0; display: flex; flex-direction: column; gap: 14px; min-height: 100%; container-type: inline-size; }
  h1 { font-size: var(--fs-xl); }
  h2 { font-size: 17px; font-weight: 700; line-height: 1.35; }
  .form, .how, .about, .words, .ed { display: flex; flex-direction: column; gap: 10px; }
  .how { gap: 6px; }
  .lead { font-size: 15px; line-height: 1.55; color: var(--tx1); }
  .small { font-size: 13px; line-height: 1.5; color: var(--tx2); }
  .field { width: 100%; padding: 9px 12px; border-radius: var(--r2); background: var(--bg2); border: 1px solid var(--line); color: var(--tx0); font-size: 15px; line-height: 1.55; }
  textarea.field { resize: vertical; }
  .s-seg { background: var(--bg2); }
  .out { display: flex; flex-direction: column; gap: 20px; flex: 1; scroll-margin-top: 12px; }
  .out:empty { display: none; }
  .txt { font-size: 15px; line-height: 1.65; white-space: pre-wrap; color: var(--tx0); }
  textarea.txt { field-sizing: content; min-height: 5lh; max-height: 60dvh; }
  .words { gap: 14px; }
  .name { font: 700 24px/1.3 var(--font-song); text-align: left; }
  .sec { border-inline-start: 4px solid var(--c); padding-inline-start: 12px; display: flex; flex-direction: column; }
  h3 { font-size: 13px; font-weight: 700; color: var(--tx1); padding: 0 0 4px; }
  .ln { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 22px; width: 100%; padding: 8px 6px; border-radius: var(--r2); font: 500 18px/1.5 var(--font-song); border-top: 1px solid var(--line); }
  h3 + .ln { border-top: 0; }
  .ln:hover:not(:disabled), .ln.on { background: var(--bg2); }
  .ln:disabled { opacity: 1; cursor: default; }
  .he { text-align: right; color: var(--tx1); }
  .en { text-align: left; color: var(--tx0); font-weight: 600; }
  .en.none { color: var(--tx2); font-weight: 400; }
  .note { font-size: 13px; line-height: 1.5; color: var(--tx2); padding: 0 6px 8px; }
  .tag { font-size: 13px; color: var(--tx2); padding: 6px; text-align: left; }
  .gap { height: 12px; }
  .same { padding: 2px 6px 4px; }
  .ed { gap: 8px; padding: 6px 6px 14px; }
  .ed .field { min-height: 44px; }
  .ask { display: flex; gap: 8px; align-items: center; }
  .ask .field { flex: 1; min-width: 0; }
  .ask :global(.btn) { flex-shrink: 0; height: 44px; }
  .alt { display: flex; flex-direction: column; gap: 1px; padding: 8px 12px; min-height: 44px; border-radius: var(--r2); background: var(--bg2); border: 1px solid var(--line); }
  .alt:hover { background: var(--bg3); }
  .alt.on { border-color: var(--tx0); }
  .alt span { font: 600 17px/1.4 var(--font-song); text-align: left; }
  .alt small { font-size: 13px; color: var(--tx2); text-align: start; }
  .err { display: flex; gap: 8px; align-items: flex-start; padding: 9px 12px; border-radius: var(--r2); font-size: 15px; line-height: 1.45; color: var(--err); background: color-mix(in srgb, var(--err) 12%, transparent); overflow-wrap: anywhere; }
  .bad { color: var(--err); }
  .bar { position: sticky; bottom: 0; z-index: 2; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: auto -20px 0; padding: 10px 20px; border-top: 1px solid var(--line); background: var(--bg1); }
  em { font-style: normal; display: flex; align-items: center; gap: 9px; font-size: 15px; color: var(--tx1); }
  .spin { width: 14px; height: 14px; flex-shrink: 0; border-radius: 50%; border: 2px solid var(--tx1); border-top-color: transparent; animation: spin .8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  @container (max-width: 560px) { .ln { grid-template-columns: 1fr; gap: 1px; } .ln .he { font-size: 16px; } }
  @media (max-width: 768px) { .page { padding: 14px 14px 0; } .bar { margin-inline: -14px; padding-inline: 14px; } .bar :global(.btn) { flex: 1 1 auto; } }
</style>
