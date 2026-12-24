<script>
  import { onDestroy } from 'svelte';
  /** 🎤 Cover: take an existing song (library / pasted / idea) and re-imagine it. */
  import { song } from '../../lib/song.js';
  import { songList } from '../../lib/songs.js';
  import { insertCover } from '../../lib/pending.js';
  import { settings, setSetting } from '../../lib/settings.js';
  import { coverState as cv, coverStep, coverAbort, coverErr, setCover, resetCover, aside, bringBack, swap, resultOf } from '../../lib/coverState.js';
  import { RECIPES, TOUCH, COVER_LANGS, recipe as getRecipe, touch as getTouch } from '../../lib/coverRecipes.js';
  import { GENRES, GENRE_GROUPS } from '../../lib/data/genres.js';
  import { generate, busy, phase, orAbort } from '../../lib/ai.js';
  import { parseWild, parseLines } from '../../lib/lyricsParse.js';
  import { buildLyrics } from '../../lib/suno.js';
  import { nikudLyrics, unvocalizedWords, HEBREW_RE } from '../../lib/hebrew/nikud.js';
  import { copyText } from '../../lib/clipboard.js';
  import { toast } from '../../lib/toast.js';
  import { t } from '../../lib/i18n.js';
  import { ORIGINAL } from '../../lib/data/languages.js';
  import SunoFixPanel from './SunoFixPanel.svelte';
  import { runSunoFix } from '../../lib/sunoFix.js';
  import Button from '../ui/Button.svelte';
  import Icon from '../ui/Icon.svelte';

  let { wide = false } = $props();
  let onScreen = true;
  onDestroy(() => (onScreen = false));
  let ideasBusy = $state(false);
  const nikudBusy = $derived($coverStep === 'nikud');
  const fixBusy = $derived($coverStep === 'fix');

  const rec = $derived(getRecipe($cv.recipe));
  const lib = $derived($songList);
  const srcSong = $derived($cv.source === 'library' ? lib.find(s => s.id === $cv.songId) || null : null);
  const secondSong = $derived(lib.find(s => s.id === $cv.secondId) || null);
  const srcTitle = $derived($cv.source === 'library' ? (srcSong?.title || '') : $cv.source === 'paste' ? $cv.title : '');
  const srcLyrics = $derived($cv.source === 'library' ? (srcSong ? buildLyrics(srcSong) : '') : $cv.source === 'paste' ? $cv.lyrics : '');
  const hasSource = $derived($cv.source === 'idea' ? !!$cv.idea.trim() : !!srcLyrics.trim());
  const targetLabel = $derived($cv.targetText.trim() || GENRES.find(g => g.id === $cv.targetFamily)?.label || '');
  const wild = $derived($cv.outMode === 'cover' ? parseWild($cv.output) : { title: '', style: '', lyrics: '' });
  const ideas = $derived(parseLines($cv.dirs));
  const bare = $derived(!$coverStep && $cv.outMode === 'cover' ? unvocalizedWords(wild.lyrics).length : 0);

  function fields(mode) {
    const r = getRecipe($cv.recipe), tc = getTouch($cv.touch);
    const target = r.needsTarget ? targetLabel : $cv.targetText.trim();
    return {
      mode, model: $settings.aiModel === 'fast' ? 'fast' : 'quality',
      idea: $cv.source === 'idea' ? $cv.idea : '',
      srcTitle, srcLyrics, srcStyle: srcSong?.style || '',
      secondTitle: r.needsSecond ? secondSong?.title || '' : '', secondLyrics: r.needsSecond && secondSong ? buildLyrics(secondSong) : '',
      recipe: r.prompt, target, touchRule: tc.prompt, keepWords: $cv.touch === 'keep',
      // "Original language" = keep whatever the song is written in, no translation
      targetLanguage: $cv.language === ORIGINAL ? 'the same language as the original song (do not translate; keep its dialect and slang)'
        : r.needsLang ? $cv.language : ($cv.language !== 'Hebrew' ? $cv.language : ''),
      language: $cv.language === ORIGINAL ? 'the language of the original song' : $cv.language, topic: r.needsTopic ? $cv.topic : '', notes: $cv.notes,
      // the server's default context (current song lyrics) must not leak into the cover
      lyrics: srcLyrics, title: srcTitle, style: '',
    };
  }
  async function run() {
    if ($coverStep) { coverAbort.current?.abort(); return; }
    if ($busy) return;
    if (!hasSource) return toast($t('cvNoSource'), 'error');
    coverErr.set('');
    const voice = $song.voice || '';
    // the cover before this one is kept (↩), and comes back by itself when nothing new was written
    setCover({ ...aside($cv), output: '', outMode: 'cover', fix: null, applied: false, at: Date.now(), forSong: $song.id });
    const ctrl = coverAbort.current = new AbortController(); coverStep.set('write');
    try {
      const r = await generate(fields('coverSong'), (_, full) => setCover({ output: full }), { signal: ctrl.signal });
      let text = r.text;
      if ($settings.autoSunoFix && HEBREW_RE.test(text) && !ctrl.signal.aborted) {
        setCover({ output: text });
        try { text = await fixCover(text, ctrl.signal); }
        catch (e) { if (e.code !== 'aborted') toast($t('fxFail'), 'error', 5000); }
      }
      setCover({ output: text });
      if ($settings.autoNikud && HEBREW_RE.test(text) && !ctrl.signal.aborted) { coverStep.set('nikud'); try { text = await orAbort(nikudLyrics(text, null, voice), ctrl.signal); } catch {} }
      setCover({ output: text });
    } catch (e) {
      if (e.partial) setCover({ output: e.partial });
      if (e.code !== 'aborted') {
        const msg = $t('aiErr_' + e.code) !== 'aiErr_' + e.code ? $t('aiErr_' + e.code) : $t('aiErr_api_error');
        coverErr.set(msg + (e.detail ? ' — ' + e.detail : ''));
        if (!onScreen) toast(msg + (bringBack($cv) ? '. ' + $t('genBack') : ''), 'error', 6000);
      }
    }
    finally {
      coverAbort.current = null; coverStep.set('');
      if (!$cv.output.trim()) setCover(bringBack($cv) || { outMode: '', applied: true });
    }
  }
  /** ↩ the cover before this one (press again to go forward) */
  function swapPrev() { if ($cv.prev && !$coverStep) setCover(swap($cv)); }
  /** 6 directions: shown next to the cover, never instead of it */
  async function suggest() {
    if (ideasBusy || $busy || $coverStep) return;
    if (!hasSource) return toast($t('cvNoSource'), 'error');
    const before = $cv.dirs;
    ideasBusy = true; setCover({ dirs: '' });
    try { const r = await generate({ ...fields('coverIdeas'), model: 'fast' }, (_, full) => setCover({ dirs: full })); setCover({ dirs: r.text }); }
    catch (e) { if (before.trim()) setCover({ dirs: before }); if (e.code !== 'aborted') toast($t('aiErr_api_error'), 'error'); }
    finally { ideasBusy = false; }
  }
  /* ── 🗣 prepare for Suno: spelling for Suno, and the original song's line lengths ── */
  async function fixCover(full, signal) {
    const w = parseWild(full);
    coverStep.set('fix');
    const r = await runSunoFix(w.lyrics || full, {
        keepWords: $cv.touch === 'keep', srcLyrics: $cv.touch === 'rewrite' ? '' : srcLyrics,
        style: w.style, form: '', language: $cv.language === ORIGINAL ? '' : $cv.language,
      }, { signal });
    setCover({ fix: { before: full, changes: r.changes } });
    return `TITLE: ${w.title}\nSTYLE: ${w.style}\n\n${r.lyrics}`;
  }
  async function fixOut() {
    if ($busy || $coverStep) return;
    const ctrl = coverAbort.current = new AbortController();
    try {
      const was = $cv.output, voice = $song.voice || '';
      let text = await fixCover(was, ctrl.signal);
      if ($settings.autoNikud && HEBREW_RE.test(text)) { coverStep.set('nikud'); try { text = await orAbort(nikudLyrics(text, null, voice), ctrl.signal); } catch {} }
      setCover({ output: text, ...(text !== was ? { applied: false, forSong: $song.id, at: Date.now() } : {}) });
      toast($t('fxDone'), 'success');
    } catch (e) { if (e.code !== 'aborted') toast($t('fxFail'), 'error', 5000); }
    finally { coverAbort.current = null; coverStep.set(''); }
  }
  function revertFix() { if (!$cv.fix?.before) return; setCover({ output: $cv.fix.before, fix: null, applied: false, forSong: $song.id, at: Date.now() }); }
  /* ↺ reset: an empty Cover form and no result */
  function resetAll() {
    if ($busy || ideasBusy || $coverStep) return;
    if (!confirm($t('resetConfirmCover'))) return;
    resetCover(); coverErr.set('');
    toast($t('resetDone'), 'success');
  }
  function useIdea(line) { setCover({ recipe: 'free', notes: line, dirs: '' }); toast($t('cvUseIdea'), 'success'); }

  function applyNew() {
    if (!insertCover()) return toast($t('toastNothing'), 'error');
    toast($t('cvSaved'), 'success');
  }
  function applyReplace() {
    if (!wild.lyrics.trim()) return toast($t('toastNothing'), 'error');
    if (!confirm($t('cvReplaceConfirm'))) return;
    toast($t('toastReplacedLyrics', { n: insertCover({ replace: true }) }), 'success', 4000);
  }
  async function copyOut() { (await copyText([wild.style, wild.lyrics].filter(Boolean).join('\n\n'))) ? toast($t('toastAllCopied'), 'success') : toast($t('toastCopyFail'), 'error'); }
  async function vocalize() {
    if ($coverStep) return;
    const ctrl = coverAbort.current = new AbortController();
    coverStep.set('nikud');
    try { const w = parseWild($cv.output); const l = await orAbort(nikudLyrics(w.lyrics), ctrl.signal); if (l !== w.lyrics) setCover({ output: `TITLE: ${w.title}\nSTYLE: ${w.style}\n\n${l}`, applied: false, forSong: $song.id, at: Date.now() }); } catch {}
    coverAbort.current = null; coverStep.set('');
  }
  /* wide layout: no empty result column until there is a result */
  const hasResult = $derived(!!($cv.output || $cv.dirs || $coverStep || ideasBusy || $coverErr));
  const groups = GENRE_GROUPS.map(g => ({ g, items: GENRES.filter(x => x.group === g) }));
</script>

<div class="tab" class:wide class:solo={wide && !hasResult}>
  <div class="brief">
    <h2 class="ttl">🎤 {$t('cvTitle')}</h2>

    <div class="block">
      <div class="lbl">{$t('cvSource')}</div>
      <div class="seg">
        <button class:on={$cv.source === 'library'} onclick={() => setCover({ source: 'library' })}>📚 {$t('cvSrcLibrary')}</button>
        <button class:on={$cv.source === 'paste'} onclick={() => setCover({ source: 'paste' })}>📋 {$t('cvSrcPaste')}</button>
        <button class:on={$cv.source === 'idea'} onclick={() => setCover({ source: 'idea' })}>💡 {$t('cvSrcIdea')}</button>
      </div>
      {#if $cv.source === 'library'}
        <select class="field" bind:value={$cv.songId}>
          <option value="">{$t('cvPick')}</option>
          {#each lib as s (s.id)}<option value={s.id}>{s.title || $t('untitled')} · {(s.sections || []).length} {$t('sectionsN')}</option>{/each}
        </select>
        {#if srcSong && !srcLyrics.trim()}<p class="warn">{$t('cvNoLyrics')}</p>{/if}
        {#if srcSong?.coverOf}<p class="faint small">{$t('cvCoverOf')}: {srcSong.coverOf.title}</p>{/if}
      {:else if $cv.source === 'paste'}
        <input class="field" placeholder={$t('cvPasteTitle')} bind:value={$cv.title} />
        <textarea class="field" rows="7" placeholder={$t('cvPasteLyrics')} bind:value={$cv.lyrics} dir="auto"></textarea>
      {:else}
        <textarea class="field" rows="3" placeholder={$t('cvIdeaPh')} bind:value={$cv.idea}></textarea>
      {/if}
    </div>

    <div class="block">
      <div class="lbl">{$t('cvRecipe')}</div>
      <div class="chips">
        {#each RECIPES as r (r.id)}<button class="chip" class:on={$cv.recipe === r.id} onclick={() => setCover({ recipe: r.id })} title={r.en}>{$settings.lang === 'he' ? r.he : r.en}</button>{/each}
      </div>
      {#if rec.needsTarget}
        <div class="lbl">{$t('cvTarget')}</div>
        <div class="row">
          <select class="field" bind:value={$cv.targetFamily}>
            <option value="">—</option>
            {#each groups as gr}<optgroup label={gr.g}>{#each gr.items as g}<option value={g.id}>{g.label}</option>{/each}</optgroup>{/each}
          </select>
          <input class="field" placeholder={$t('cvTargetFree')} bind:value={$cv.targetText} dir="ltr" />
        </div>
      {/if}
      {#if rec.needsSecond}
        <select class="field" bind:value={$cv.secondId}>
          <option value="">{$t('cvPickSecond')}</option>
          {#each lib as s (s.id)}{#if s.id !== $cv.songId}<option value={s.id}>{s.title || $t('untitled')}</option>{/if}{/each}
        </select>
      {/if}
      {#if rec.needsTopic}<input class="field" placeholder={$t('cvTopic')} bind:value={$cv.topic} />{/if}
    </div>

    <div class="block">
      <div class="lbl">{$t('cvTouch')}</div>
      <div class="seg">
        {#each TOUCH as tc (tc.id)}<button class:on={$cv.touch === tc.id} onclick={() => setCover({ touch: tc.id })}>{$settings.lang === 'he' ? tc.he : tc.en}</button>{/each}
      </div>
      <div class="row">
        <label class="lbl2">{$t('cvLang')} <select class="field" bind:value={$cv.language}>{#each COVER_LANGS as l}<option value={l}>{l}</option>{/each}</select></label>
      </div>
      <textarea class="field" rows="2" placeholder={$t('cvNotes')} bind:value={$cv.notes}></textarea>
      <p class="faint small">{$t('cvHint')}</p>
    </div>

    <label class="fxchk" title={$t('fxTitle')}><input type="checkbox" checked={$settings.autoSunoFix} onchange={e => setSetting('autoSunoFix', e.target.checked)} /> 🗣 {$t('fxAutoCover')}</label>
    <div class="actions">
      <Button variant={$coverStep ? 'danger' : 'primary'} icon="sparkles" onclick={run} disabled={$busy && !$coverStep}>{$coverStep ? $t('aiStop') : $t('cvRun')}</Button>
      <Button variant="ghost" onclick={suggest} disabled={ideasBusy || $busy || !!$coverStep}>💡 {ideasBusy ? $t('cvIdeasBusy') : $t('cvIdeas')}</Button>
      <span class="grow"></span>
      <Button variant="ghost" onclick={resetAll} disabled={$busy || ideasBusy || !!$coverStep} title={$t('resetTitleCover')}>↺ {$t('reset')}</Button>
    </div>
    {#if $cv.prev && !$cv.output && !$coverStep}<p class="faint small"><button class="linkBtn" title={$t('aiPrevTitle')} onclick={swapPrev}>↩ {$t('aiPrevBack')}</button></p>{/if}
    {#if $coverErr}<div class="err"><Icon name="alert" size={14} /> {$coverErr}</div>{/if}
  </div>

  <div class="result">
    {#if $cv.dirs || ideasBusy}
      <section class="out">
        <div class="hd">
          <span class="lbl">{$t('cvIdeas')} {#if ideasBusy}<span class="ph">{$t('cvIdeasBusy')}</span>{/if}</span>
          <Button size="sm" variant="ghost" icon="x" title={$t('clear')} onclick={() => setCover({ dirs: '' })} disabled={ideasBusy} />
        </div>
        <ul class="ideas">{#each ideas as it, i (i)}<li><button onclick={() => useIdea(it)}><span class="n">{i + 1}</span>{it}</button></li>{/each}</ul>
      </section>
    {/if}
    {#if $cv.output || $coverStep}
      <section class="out">
        <div class="hd">
          <span class="lbl">{$t('cvResult')} {#if fixBusy}<span class="ph">🗣 {$t('fxBusy')}</span>{:else if nikudBusy}<span class="ph">{$t('aiNikud')}</span>{:else if $coverStep}<span class="ph">{$phase === 'writing' ? $t('aiWriting') : $t('aiConnecting')}</span>{/if}</span>
          {#if bare}<button class="nkBtn" onclick={vocalize}>נ׳ {$t('aiNikudAll')} <span class="n">{bare}</span></button>{/if}
          {#if $cv.prev && !$coverStep}<button class="nkBtn prev" title={$t('aiPrevTitle')} onclick={swapPrev}>↩ {$t('aiPrev')}</button>{/if}
          <Button size="sm" variant="ghost" icon="copy" title={$t('copy')} onclick={copyOut} />
          <Button size="sm" variant="ghost" icon="x" title={$t('clear')} onclick={() => setCover({ output: '', outMode: '', fix: null, applied: true, prev: resultOf($cv) })} disabled={!!$coverStep} />
        </div>
        {#if wild.title || wild.style}
          <div class="wildhd">
            {#if wild.title}<div class="wt">{wild.title}</div>{/if}
            {#if wild.style}<div class="wstyle mono">{wild.style}</div>{/if}
          </div>
        {/if}
        <pre class="box" class:dim={nikudBusy || fixBusy} dir="auto">{wild.lyrics || $cv.output}</pre>
        {#if fixBusy}<SunoFixPanel busy={true} />
        {:else if !$coverStep && wild.lyrics}<SunoFixPanel info={$cv.fix} disabled={$busy} text={wild.lyrics} onRun={fixOut} onRevert={revertFix} />{/if}
        {#if !$coverStep && wild.lyrics}
          <div class="apply">
            <Button variant="primary" icon="check" onclick={applyNew}>{$t('cvSaveNew')}</Button>
            <Button variant="ghost" onclick={applyReplace}>{$t('cvReplace')}</Button>
            <Button variant="ghost" icon="undo" onclick={run} disabled={$busy}>{$t('aiAgain')}</Button>
          </div>
        {/if}
      </section>
    {/if}
  </div>
</div>

<style>
  .linkBtn { font-size: var(--fs-xs); font-weight: 700; color: var(--accent); }
  .tab { display: flex; flex-direction: column; gap: 14px; padding: 12px 12px 24px; }
  .tab.wide { display: grid; grid-template-columns: minmax(0, 1fr) minmax(300px, 380px); gap: 18px; padding: 14px 18px 28px; align-items: start; }
  .tab.wide .result { position: sticky; top: 14px; display: flex; flex-direction: column; gap: 10px; }
  .tab.wide.solo { grid-template-columns: minmax(0, 920px); justify-content: center; }
  .tab.wide.solo .result { display: none; }
  .brief { display: flex; flex-direction: column; gap: 12px; }
  .ttl { font-size: var(--fs-lg); }
  .block { display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: var(--r3); background: var(--bg1); border: 1px solid var(--line); }
  .lbl { font-size: var(--fs-xs); font-weight: 700; color: var(--tx1); }
  .lbl2 { display: flex; align-items: center; gap: 8px; font-size: var(--fs-xs); font-weight: 700; color: var(--tx1); }
  .field { width: 100%; padding: 8px 10px; border-radius: var(--r2); background: var(--bg2); border: 1px solid var(--line); color: var(--tx0); font-size: var(--fs-sm); }
  textarea.field { resize: vertical; line-height: 1.55; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; }
  .row .field { flex: 1; min-width: 160px; }
  .seg { display: flex; gap: 6px; flex-wrap: wrap; }
  .seg button { padding: 7px 12px; border-radius: 999px; background: var(--bg2); border: 1px solid var(--line); color: var(--tx1); font-size: var(--fs-sm); font-weight: 600; }
  .seg button.on { background: var(--accent-bg); border-color: var(--accent-bd); color: var(--accent); }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip { padding: 6px 11px; border-radius: 999px; background: var(--bg2); border: 1px solid var(--line); color: var(--tx1); font-size: var(--fs-xs); font-weight: 600; }
  .chip.on { background: var(--accent-bg); border-color: var(--accent); color: var(--accent); }
  .warn { font-size: var(--fs-xs); color: var(--warn); font-weight: 700; }
  .small { font-size: var(--fs-xs); line-height: 1.5; }
  .actions { display: flex; gap: 8px; flex-wrap: wrap; }
  .grow { flex: 1; }
  .err { display: flex; gap: 6px; align-items: flex-start; font-size: var(--fs-sm); color: var(--err); }
  .out { display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: var(--r3); background: var(--bg1); border: 1px solid var(--line); }
  .hd { display: flex; align-items: center; gap: 6px; }
  .hd .lbl { flex: 1; display: flex; gap: 8px; align-items: center; }
  .ph { font-size: var(--fs-xs); color: var(--accent); font-weight: 600; }
  .nkBtn { display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border-radius: 999px; font-size: var(--fs-xs); font-weight: 700; color: var(--warn); background: color-mix(in srgb, var(--warn) 12%, transparent); border: 1px solid color-mix(in srgb, var(--warn) 40%, transparent); }
  .nkBtn .n { font-size: 10px; padding: 0 5px; border-radius: 999px; background: var(--warn); color: var(--bg0); }
  .wildhd { display: flex; flex-direction: column; gap: 4px; }
  .wt { font-weight: 800; font-size: var(--fs-md); }
  .wstyle { font-size: var(--fs-xs); color: var(--tx1); direction: ltr; text-align: start; }
  .box { background: var(--bg2); border: 1px solid var(--line); border-radius: var(--r2); padding: 12px 14px; font-family: var(--font-ui); font-size: var(--fs-md); line-height: 1.7; white-space: pre-wrap; word-break: break-word; max-height: 50vh; overflow: auto; min-height: 60px; }
  .tab.wide .box { max-height: calc(100dvh - var(--top-h) - var(--export-h) - 200px); font-size: var(--fs-sm); }
  .box.dim { opacity: .45; }
  .apply { display: flex; flex-wrap: wrap; gap: 6px; }
  .ideas { list-style: none; display: flex; flex-direction: column; gap: 6px; }
  .ideas button { width: 100%; display: flex; gap: 10px; align-items: flex-start; text-align: start; padding: 9px 12px; border-radius: var(--r2); background: var(--bg2); border: 1px solid var(--line); font-size: var(--fs-sm); line-height: 1.5; color: var(--tx0); }
  .ideas button:hover { border-color: var(--accent); }
  .ideas .n { flex-shrink: 0; width: 20px; height: 20px; border-radius: 50%; display: grid; place-items: center; font-size: 11px; font-weight: 700; background: var(--bg3); color: var(--tx1); }
  .fxchk { display: flex; align-items: center; gap: 6px; font-size: var(--fs-xs); font-weight: 600; color: var(--tx1); cursor: pointer; }
  .fxchk input { accent-color: var(--accent); }
</style>
