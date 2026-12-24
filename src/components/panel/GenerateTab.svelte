<script>
  import { onDestroy } from 'svelte';
  import { song, actions } from '../../lib/song.js';
  import { settings, setSetting } from '../../lib/settings.js';
  import { limits } from '../../lib/suno.js';
  import { t } from '../../lib/i18n.js';
  import { toast } from '../../lib/toast.js';
  import { generate, busy, phase, orAbort } from '../../lib/ai.js';
  import { nikudLyrics, unvocalizedWords, HEBREW_RE } from '../../lib/hebrew/nikud.js';
  import { genState as g, setGen, setGenOf, genOf, genRun, genErr, blankMix, genAbort, resetGen, isPending, restoreCleared, aside, bringBack, swap, resultOf } from '../../lib/genState.js';
  import { insertGen } from '../../lib/pending.js';
  import { settleLeft } from '../../lib/session.js';
  import { voiceOf } from '../../lib/songs.js';
  import { parseWild, parseLines, parseCover } from '../../lib/lyricsParse.js';
  import { copyText } from '../../lib/clipboard.js';
  import Button from '../ui/Button.svelte';
  import Icon from '../ui/Icon.svelte';
  import CoverGen from './CoverGen.svelte';
  import StyleBox from './StyleBox.svelte';
  import StructureBuilder from './StructureBuilder.svelte';
  import { enforceStructure, sunoTag } from '../../lib/structure.js';
  import SunoFixPanel from './SunoFixPanel.svelte';
  import { runSunoFix } from '../../lib/sunoFix.js';
  import ArtistBar from './ArtistBar.svelte';
  import { activeArtist, tagSong } from '../../lib/artists.js';

  import { FORM_GROUPS } from '../../lib/data/forms.js';
  import { genreHint } from '../../lib/genreHint.js';
  import { LANGS } from '../../lib/data/languages.js';
  const RHYMES = ['auto', 'AABB', 'ABAB', 'ABCB', 'AAAA', 'free verse'];
  const VOICES = ['male rapper', 'female rapper', 'two rappers trading bars', 'male singer', 'female singer', 'male & female duet',
    'male cantor (chazan)', 'female opera soprano', 'male opera tenor', 'children choir', 'gospel choir', 'kid singer',
    'robotic vocoder voice', 'whispering narrator', 'elderly storyteller', 'crowd chant'];
  const MIX_SLOTS = [['verse', 'aiSlotVerse'], ['chorus', 'aiSlotChorus'], ['bridge', 'aiSlotBridge'], ['intro', 'aiSlotIntro'], ['outro', 'aiSlotOutro']];
  const RHYTHMIC = ['rap / hip-hop', 'trap', 'drill', 'spoken word', 'punk', 'reggaeton'];
  const MELODIC  = ['hasidic', 'opera', 'gospel', 'mizrahi', 'piyyut / religious', 'children\'s song', 'synthwave', 'ballad', 'musical theatre', 'k-pop', 'country', 'metal'];
  const RAP_V  = ['male rapper', 'female rapper', 'two rappers trading bars'];
  const SING_V = ['female singer', 'male singer', 'male cantor (chazan)', 'female opera soprano', 'male opera tenor', 'children choir', 'gospel choir', 'kid singer'];

  let { wide = false } = $props();
  const error = $derived($genErr?.songId === $song.id ? $genErr.code : '');
  const errorDetail = $derived(error ? $genErr.detail : '');
  let onScreen = true;
  onDestroy(() => (onScreen = false));
  /* what is running for the song on screen (a run of another song goes on by itself) */
  const mine = $derived($genRun?.songId === $song.id ? $genRun : null);
  const working = $derived($busy || !!$genRun);
  const lyricRun = $derived(mine && mine.mode !== 'titles' && mine.mode !== 'cover' ? mine : null);
  const nikudBusy = $derived(mine?.step === 'nikud');
  const fixBusy = $derived(mine?.step === 'fix');
  /* saved intro signatures */
  const savedTags = $derived(Array.isArray($settings.producerTags) ? $settings.producerTags : []);
  function saveTag() {
    const v = ($settings.producerTag || '').trim(); if (!v) return;
    if (!savedTags.includes(v)) setSetting('producerTags', [...savedTags, v]);
    toast($t('aiTagSaved'), 'success');
  }
  function removeTag(v) { setSetting('producerTags', savedTags.filter(x => x !== v)); }
  const bare = $derived(!lyricRun && ($g.outMode === 'song' || $g.outMode === 'wild') ? unvocalizedWords(shown).length : 0);
  /** the run ended after its song was left: the lyrics there must stay reachable */
  function left(r) { if ($song.id !== r.songId) settleLeft(r.songId); }
  /* a run belongs to one song, whichever song is open when it ends */
  function begin(mode, step = 'write') {
    const ctrl = new AbortController(), songId = $song.id, first = $song.voice || '';
    genAbort.current = ctrl; genRun.set({ songId, mode, step, prog: '' });
    return {
      ctrl, songId, get voice() { return voiceOf(songId) ?? first; },
      step: (s, prog = '') => { if (genAbort.current === ctrl) genRun.set({ songId, mode, step: s, prog }); },
      end: () => { if (genAbort.current === ctrl) { genAbort.current = null; genRun.set(null); } },
    };
  }
  async function vocalize(text, run) {
    run.step('nikud');
    try { return await orAbort(nikudLyrics(text, (d, n) => run.step('nikud', n > 1 ? `${d}/${n}` : ''), run.voice), run.ctrl.signal); }
    catch (e) { if (e.code !== 'aborted') toast($t('toastNikudFail'), 'error'); return text; }
  }
  async function vocalizeOut() {
    if ($busy || $genRun) return;
    const r = begin('nikud', 'nikud'), was = $g.output;
    try {
      const text = await vocalize(was, r);
      if (r.ctrl.signal.aborted) return;
      if (genOf(r.songId)?.output !== was) return toast($t('resultChanged'), 'error', 5000);
      if (text !== was) setGenOf(r.songId, { output: text, applied: false });
      const left = unvocalizedWords(text).length;
      toast(left ? $t('aiNikudPartial', { n: left }) : $t('toastNikudDone'), left ? 'error' : 'success');
    } finally { r.end(); left(r); }
  }

  /* ── idea generator ─────────────────────────────────────────── */
  let ideas = $state([]);
  let ideasBusy = $state(false);
  async function suggestIdeas() {
    if (ideasBusy) return;
    ideasBusy = true; ideas = [];
    try {
      const r = await generate({ mode: 'ideas', model: 'fast', idea: $g.idea, form: $g.form, language: $g.language, persona: $g.persona, style: $g.useStyle ? $song.style : '' },
        (_, full) => { ideas = parseLines(full); });
      ideas = parseLines(r.text).slice(0, 3);
    } catch (e) { if (e.code !== 'aborted') toast($t('aiErr_' + e.code) !== 'aiErr_' + e.code ? $t('aiErr_' + e.code) : $t('aiErr_api_error'), 'error'); }
    finally { ideasBusy = false; }
  }
  /* clear the brief; the last cleared text can be brought back until the user types again */
  function clearIdea() { setGen({ idea: '', cleared: $g.idea }); ideas = []; }
  const restoreIdea = restoreCleared;
  $effect(() => { if ($g.idea && $g.cleared) setGen({ cleared: '' }); });
  /* another song: its own ideas list */
  let shownSong = $song.id;
  $effect(() => { if ($song.id !== shownSong) { shownSong = $song.id; ideas = []; } });
  function useIdea(txt) { setGen({ idea: txt }); ideas = []; toast($t('aiIdeaSet'), 'success'); }

  /* ── musical structure ───────────────────────────────────────── */
  const styleBpm = $derived(($song.style.match(/(\d{2,3})\s*BPM/i) || [])[1] || '');
  function musicPayload() {
    if (!$g.musicOn) return {};
    const m = $g.music;
    return { music: { bpm: m.bpm || styleBpm, sig: m.sig, linesPerBar: m.linesPerBar === 'auto' ? '' : m.linesPerBar,
      bars: m.bars.filter(r => r.name && r.name.trim()).map(r => ({ ...r, tag: sunoTag(r) })) } };
  }

  const lim = $derived(limits($settings.sunoVersion));
  const wild = $derived($g.outMode === 'wild' ? parseWild($g.output) : null);
  const titles = $derived(parseLines($g.titles));
  const cover = $derived(parseCover($g.art));
  const COVER_ROWS = [['main', 'aiCoverMain'], ['negative', 'aiCoverNegative'], ['photo', 'aiCoverPhoto'], ['illustrated', 'aiCoverIllustrated'], ['minimal', 'aiCoverMinimal'], ['gemini', 'aiCoverGemini'], ['text', 'aiCoverText']];
  async function copyPart(txt) { (await copyText(txt)) ? toast($t('toastAllCopied'), 'success') : toast($t('toastCopyFail'), 'error'); }
  function saveCover() { actions.setCoverPrompt($g.art); toast($t('aiCoverSaved'), 'success'); }
  const shown = $derived($g.outMode === 'wild' ? (wild?.lyrics ?? '') : $g.output);

  const pick = a => a[Math.floor(Math.random() * a.length)];
  function shuffleMix() {
    const flip = Math.random() < 0.25;
    const third = Math.random() < 0.5;
    setGen({ mixOn: true, mix: {
      ...$g.mix,
      verse:  { form: pick(flip ? MELODIC : RHYTHMIC), voice: pick(flip ? SING_V : RAP_V) },
      chorus: { form: pick(flip ? RHYTHMIC : MELODIC), voice: pick(flip ? RAP_V : SING_V) },
      bridge: third ? { form: pick([...RHYTHMIC, ...MELODIC]), voice: pick([...RAP_V, ...SING_V, 'crowd chant', 'robotic vocoder voice']) } : { form: '', voice: '' },
    } });
  }
  function clearMix() { setGen({ mix: blankMix() }); }
  function mixPayload() {
    if (!$g.mixOn) return {};
    const cast = [...new Set(MIX_SLOTS.map(([k]) => $g.mix[k].voice).filter(Boolean))];
    return { mix: { ...$g.mix, cast }, blend: true };
  }

  /** the payload every generation shares (lyrics, Style, titles, cover) */
  function buildFields(mode) {
    const s = $g;
    const fields = {
      mode, idea: s.idea, form: s.form, language: s.language, rhyme: s.rhyme, persona: s.persona, length: s.length, extra: s.extra,
      style: s.useStyle || mode === 'style' ? $song.style : '',
      structure: s.useStructure ? $song.sections.map(x => x.name) : null,
      ...mixPayload(),
      ...musicPayload(),
    };
    if (s.form && s.form !== 'auto') { const h = genreHint(s.form); if (h) fields.genreHint = h; }
    return fields;
  }

  const errMsg = code => ($t('aiErr_' + code) !== 'aiErr_' + code ? $t('aiErr_' + code) : $t('aiErr_api_error'));
  /** a failed run: shown above the result, and as a message when this tab is not on screen (back: the result before it returned) */
  function failed(r, e, back = false) {
    const code = e.code || 'api_error';
    genErr.set({ songId: r.songId, code, detail: (e.detail || (code === 'api_error' ? e.message : '') || '').slice(0, 160) });
    if ($song.id !== r.songId) toast($t('genFailedLeft'), 'error', 5000);
    else if (!onScreen) toast(errMsg(code) + (back ? '. ' + $t('genBack') : ''), 'error', 6000);
  }
  function stop() { genAbort.current?.abort(); }

  /** write a song. The result before it is kept (↩), and comes back by itself when nothing new was written */
  async function run(mode) {
    if (mine) return stop();
    if ($busy || $genRun) return;
    genErr.set(null);
    const st = $g, style = $song.style, fields = buildFields(mode);
    const auto = { fix: $settings.autoSunoFix, nikud: $settings.autoNikud };
    const r = begin(mode), { signal } = r.ctrl;
    const put = patch => setGenOf(r.songId, patch);
    put({ ...aside(st), output: '', outMode: mode, usage: null, fix: null, applied: false, at: Date.now(), usedIdea: st.idea, cleared: '' });
    let err = null;
    try {
      const res = await generate(fields, (_, full) => put({ output: full }), { signal });
      let text = res.text;
      if (st.musicOn && st.music.bars.length) {
        if (mode === 'wild') { const w = parseWild(text); text = `TITLE: ${w.title}\nSTYLE: ${w.style}\n\n${enforceStructure(w.lyrics, st.music.bars)}`; }
        else text = enforceStructure(text, st.music.bars);
      }
      put({ output: text, usage: res.meta?.usage || null });
      if (auto.fix && HEBREW_RE.test(text) && !signal.aborted) {
        try { const f = await fixText(text, mode, r, { style, form: st.form, language: st.language, music: fields.music }); text = f.output; put(f); }
        catch (e) { if (e.code !== 'aborted') toast($t('fxFail'), 'error', 5000); }
      }
      if (auto.nikud && HEBREW_RE.test(text) && !signal.aborted) {
        text = await vocalize(text, r);
        if (!signal.aborted) {
          put({ output: text });
          const left = unvocalizedWords(text).length;
          if (left) toast($t('aiNikudPartial', { n: left }), 'error', 6000);
        }
      }
    } catch (e) {
      if (e.code !== 'aborted') err = e;
      if (e.partial) put({ output: e.partial });
    } finally {
      r.end();
      const now = genOf(r.songId), back = now && bringBack(now);
      // nothing was written: the results before it return to their places
      if (now && !now.output.trim()) put({ ...(back || { outMode: '', applied: true }), usedIdea: st.usedIdea });
      if (err) failed(r, err, !!back);
      left(r);
    }
  }
  /** ↩ the result before this one (press again to go forward) */
  function swapPrev() { if ($g.prev && !mine) setGen(swap($g)); }

  /** title ideas ('titles') or cover art direction ('cover'): shown next to the lyrics, never instead of them */
  async function runExtra(mode) {
    if (mine) return stop();
    if ($busy || $genRun) return;
    genErr.set(null);
    const slot = mode === 'titles' ? 'titles' : 'art', before = $g[slot];
    const fields = buildFields(mode);
    // about the words just written, when they are not in the editor yet
    if (isPending($g)) {
      fields.lyrics = shown;
      if (wild?.title) fields.title = wild.title;
      if (wild?.style) fields.style = wild.style;
    }
    const r = begin(mode);
    setGen({ [slot]: '' });
    try {
      const res = await generate(fields, (_, full) => setGenOf(r.songId, { [slot]: full }), { signal: r.ctrl.signal });
      setGenOf(r.songId, { [slot]: res.text });
    } catch (e) {
      // the list before it returns; when there was none, what was written until now stays
      if (before.trim()) setGenOf(r.songId, { [slot]: before });
      if (e.code !== 'aborted') failed(r, e);
    } finally { r.end(); left(r); }
  }

  /* ── 🗣 prepare for Suno ─────────────────────────────────────── */
  async function fixText(full, mode, run, ctx) {
    const w = mode === 'wild' ? parseWild(full) : null;
    run.step('fix');
    const r = await runSunoFix(w ? w.lyrics : full, { keepWords: false, ...ctx, style: w ? w.style : ctx.style, voice: run.voice }, { signal: run.ctrl.signal });
    return { output: w ? `TITLE: ${w.title}\nSTYLE: ${w.style}\n\n${r.lyrics}` : r.lyrics, fix: { before: full, changes: r.changes } };
  }
  async function fixOut() {
    if ($busy || $genRun) return;
    const r = begin('fix', 'fix'), was = $g.output, mode = $g.outMode, nikud = $settings.autoNikud;
    try {
      const f = await fixText(was, mode, r, { style: $song.style, form: $g.form, language: $g.language, music: musicPayload().music });
      let text = f.output;
      if (nikud && unvocalizedWords(text).length) text = await vocalize(text, r);
      if (genOf(r.songId)?.output !== was) return toast($t('resultChanged'), 'error', 5000);
      setGenOf(r.songId, { fix: f.fix, ...(text !== was ? { output: text, applied: false } : {}) });
      toast($t('fxDone'), 'success');
    } catch (e) { if (e.code !== 'aborted') toast($t('fxFail'), 'error', 5000); }
    finally { r.end(); left(r); }
  }
  function revertFix() { if (!$g.fix?.before) return; setGen({ output: $g.fix.before, fix: null, applied: false }); }

  function applyLyrics(replace) {
    const had = $song.sections.some(x => (x.text || '').trim());
    const n = insertGen({ append: !replace });
    if (!n) return toast($t('toastNothing'), 'error');
    toast($t(replace && had ? 'toastReplacedLyrics' : 'toastAppliedLyrics', { n }), 'success', replace && had ? 4000 : 2200);
  }
  function applyStyle() {
    const st = $g.outMode === 'wild' ? wild.style : $g.output.trim();
    if (!st) return;
    actions.setStyle(st); tagSong(); toast($t('aiApplyStyle'), 'success');
  }
  function applyTitle(tt) {
    actions.setTitle(tt);
    // a "wild idea" brings its own title: the one just picked wins when it is put in the editor
    if (wild && isPending($g)) setGen({ output: `TITLE: ${tt}\nSTYLE: ${wild.style}\n\n${wild.lyrics}` });
    toast(tt, 'success');
  }
  async function copyOut() { (await copyText(shown)) ? toast($t('toastLyricsCopied'), 'success') : toast($t('toastCopyFail'), 'error'); }
  /* ↺ reset: an empty Create form and no result (the open song is not touched) */
  function resetAll() {
    if ($busy || $genRun) return;
    if (!confirm($t('resetConfirmCreate'))) return;
    resetGen(); ideas = []; genErr.set(null);
    toast($t('resetDone'), 'success');
  }
  function clearOut() { setGen({ output: '', outMode: '', usage: null, fix: null, applied: true, prev: resultOf($g) }); }

  /* wide layout: no empty result column; the brief takes the room until there is a result */
  const hasResult = $derived(!!($g.output || $g.titles || $g.art || mine || error));
  const errText = $derived(error ? errMsg(error) : '');
</script>

<div class="tab" class:wide={wide} class:solo={wide && !hasResult}>
  <section class="brief">
    <ArtistBar />
    <div class="ideaHd">
      <label for="ai-idea">{$t('aiIdea')}</label>
      <span class="ideaTools">
      {#if $g.idea.trim()}<button class="clrBtn" onclick={clearIdea} title={$t('aiIdeaClearTitle')}>🗑 {$t('clear')}</button>
      {:else if $g.cleared}<button class="clrBtn" onclick={restoreIdea}>↩ {$t('aiIdeaRestore')}</button>{/if}
      <button class="ideaBtn" onclick={suggestIdeas} disabled={ideasBusy || working} title={$t('aiIdeasTitle')}>
        💡 {ideasBusy ? $t('aiIdeasBusy') : ideas.length ? $t('aiIdeasMore') : $t('aiIdeas')}
      </button>
      </span>
    </div>
    <textarea id="ai-idea" class="field" rows="4" bind:value={$g.idea} placeholder={$t('aiIdeaPh')}></textarea>
    {#if ideas.length}
      <ul class="ideas">
        {#each ideas as it, i (i)}
          <li><button onclick={() => useIdea(it)}><span class="n">{i + 1}</span>{it}</button></li>
        {/each}
      </ul>
    {/if}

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

    <div class="lyrHd">📝 {$t('aiLyricsBox')}</div>
    <input class="field" bind:value={$g.persona} placeholder={$t('aiPersonaPh')} />
    <input class="field" bind:value={$g.extra} placeholder={$t('aiExtraPh')} />

    <StructureBuilder {styleBpm} />

    <div class="mix" class:on={$g.mixOn}>
      <div class="mixhd">
        <label class="chk big"><input type="checkbox" bind:checked={$g.mixOn} /> 🎭 {$t('aiMix')}</label>
        <span class="mixbtns">
          <button class="linkBtn" onclick={shuffleMix}>🎲 {$t('aiMixShuffle')}</button>
          {#if $g.mixOn}<button class="linkBtn dim" onclick={clearMix}>{$t('clear')}</button>{/if}
        </span>
      </div>
      {#if $g.mixOn}
        <p class="faint hint">{$t('aiMixHint')}</p>
        {#each MIX_SLOTS as [k, lbl]}
          <div class="mixrow">
            <span class="slot">{$t(lbl)}</span>
            <select class="field" bind:value={$g.mix[k].form}>
              <option value="">{$t('aiSameAsMain')}</option>
              {#each FORM_GROUPS as fg}<optgroup label={$settings.lang === 'he' ? fg.he : fg.en}>{#each fg.items as f}<option value={f}>{f}</option>{/each}</optgroup>{/each}
            </select>
            <select class="field" bind:value={$g.mix[k].voice}>
              <option value="">{$t('aiAutoVoice')}</option>
              {#each VOICES as v}<option value={v}>{v}</option>{/each}
            </select>
          </div>
        {/each}
        <input class="field" bind:value={$g.mix.notes} placeholder={$t('aiMixNotesPh')} />
      {/if}
    </div>

    <div class="opts">
      <label class="chk"><input type="checkbox" bind:checked={$g.useStructure} /> {$t('aiUseStructure')} <span class="faint mono">{$song.sections.map(x => x.name).join(' · ')}</span></label>
      <label class="chk"><input type="checkbox" checked={$settings.autoNikud} onchange={e => setSetting('autoNikud', e.target.checked)} /> {$t('aiAutoNikud')}</label>
      <label class="chk" title={$t('fxTitle')}><input type="checkbox" checked={$settings.autoSunoFix} onchange={e => setSetting('autoSunoFix', e.target.checked)} /> 🗣 {$t('fxAuto')}</label>
      <label class="chk"><input type="checkbox" checked={$settings.producerTagOn} onchange={e => setSetting('producerTagOn', e.target.checked)} /> {$t('aiTag')}
        {#if $activeArtist?.tag}<span class="artTag mono" dir="ltr">{$activeArtist.tag}</span><span class="faint">{$t('arTagFrom', { name: $activeArtist.name })}</span>{:else}
        <input class="field tagIn" value={$settings.producerTag} oninput={e => setSetting('producerTag', e.target.value)} placeholder="It's a Denver Production" dir="ltr" />
        <button class="tagSave" type="button" onclick={saveTag} disabled={!($settings.producerTag || '').trim() || savedTags.includes(($settings.producerTag || '').trim())} title={$t('aiTagSaveTitle')}>💾</button>{/if}</label>
      {#if savedTags.length && !$activeArtist?.tag}
        <div class="tagList">
          {#each savedTags as tg (tg)}
            <span class="tagChip" class:on={tg === ($settings.producerTag || '').trim()}>
              <button type="button" class="pick" onclick={() => setSetting('producerTag', tg)} title={$t('aiTagUse')}>{tg}</button>
              <button type="button" class="x" onclick={() => removeTag(tg)} title={$t('delete')}>×</button>
            </span>
          {/each}
        </div>
      {/if}
      <div class="model">
        <span>{$t('aiModel')}</span>
        <button class:on={$settings.aiModel !== 'fast'} onclick={() => setSetting('aiModel', 'quality')}>{$t('aiQuality')}</button>
        <button class:on={$settings.aiModel === 'fast'} onclick={() => setSetting('aiModel', 'fast')}>{$t('aiFast')}</button>
      </div>
    </div>

    <div class="actions">
      <Button variant="primary" icon={mine ? 'x' : 'sparkles'} size="lg" onclick={() => run('song')} disabled={working && !mine}>{mine ? $t('aiStop') : $t('aiWriteSong')}</Button>
      <Button icon="dice" onclick={() => run('wild')} disabled={working}>{$t('aiWild')}</Button>
      <Button variant="ghost" icon="pen" onclick={() => runExtra('titles')} disabled={working}>{$t('aiTitles')}</Button>
      <Button variant="ghost" onclick={() => runExtra('cover')} disabled={working} title={$t('aiCoverTitle')}>🎨 {$t('aiCover')}</Button>
      <span class="grow"></span>
      <Button variant="ghost" onclick={resetAll} disabled={working} title={$t('resetTitleCreate')}>↺ {$t('reset')}</Button>
    </div>
    {#if $g.prev && !$g.output && !mine}<p class="faint small"><button class="linkBtn" title={$t('aiPrevTitle')} onclick={swapPrev}>↩ {$t('aiPrevBack')}</button></p>{/if}
    {#if $genRun && !mine}<p class="faint small">{$t('genBusyElse')} <button class="linkBtn" onclick={stop}>{$t('aiStop')}</button></p>{/if}
  </section>

  <div class="result">
  {#if error}
    <div class="err"><Icon name="alert" size={14} /> <span>{errText}{#if errorDetail}<span class="detail mono">{errorDetail}</span>{/if}</span></div>
  {/if}


  {#if $g.titles || mine?.mode === 'titles'}
    <section class="out">
      <div class="hd">
        <span class="lbl">{$t('aiTitles')} {#if mine?.mode === 'titles'}<span class="ph">{$t('aiThinking')}</span><span class="dots">●●●</span>{/if}</span>
        <Button size="sm" variant="ghost" icon="x" title={$t('clear')} onclick={() => setGen({ titles: '' })} disabled={mine?.mode === 'titles'} />
      </div>
      <ul class="titles">{#each titles as tt}<li><button onclick={() => applyTitle(tt)} disabled={!!lyricRun && $g.outMode === 'wild'}>{tt}</button></li>{/each}</ul>
      {#if !working}<div class="apply"><Button variant="ghost" size="sm" icon="undo" onclick={() => runExtra('titles')}>{$t('aiAgain')}</Button></div>{/if}
    </section>
  {/if}

  {#if $g.art || mine?.mode === 'cover'}
    <section class="out">
      <div class="hd">
        <span class="lbl">{$t('aiCover')} {#if mine?.mode === 'cover'}<span class="ph">{$phase === 'writing' ? $t('aiWriting') : $t('aiThinking')}</span><span class="dots">●●●</span>{/if}</span>
        <Button size="sm" variant="ghost" icon="x" title={$t('clear')} onclick={() => setGen({ art: '' })} disabled={mine?.mode === 'cover'} />
      </div>
      {#if mine?.mode !== 'cover' && cover.main}
        <div class="cover">
          {#each COVER_ROWS as [k, lbl]}
            {#if cover[k]}
              <div class="cv" class:main={k === 'main'}>
                <div class="cvhd"><span class="lbl">{$t(lbl)}</span><button class="cpy" onclick={() => copyPart(cover[k])}><Icon name="copy" size={13} /> {$t('copy')}</button></div>
                <pre class="cvtext" dir={k === 'text' ? 'auto' : 'ltr'}>{cover[k]}</pre>
              </div>
            {/if}
          {/each}
          <CoverGen {cover} />
          <p class="faint small">{$t('aiCoverHint')}</p>
        </div>
      {:else}<pre class="box" dir="ltr">{$g.art}</pre>{/if}
      {#if !working}
        <div class="apply">
          <Button variant="primary" icon="check" onclick={saveCover}>{$t('aiCoverSave')}</Button>
          <Button variant="ghost" icon="copy" onclick={() => copyPart(cover.main || '')}>{$t('aiCoverCopyMain')}</Button>
          <Button variant="ghost" icon="undo" onclick={() => runExtra('cover')}>{$t('aiAgain')}</Button>
        </div>
      {/if}
    </section>
  {/if}

  {#if $g.output || lyricRun}
    <section class="out">
      <div class="hd">
        <span class="lbl">{$t('aiResult')} {#if fixBusy}<span class="ph">🗣 {$t('fxBusy')}</span><span class="dots">●●●</span>{:else if nikudBusy}<span class="ph">{$t('aiNikud')}</span><span class="dots">●●●</span>{:else if lyricRun}<span class="ph">{$phase === 'writing' ? $t('aiWriting') : $phase === 'fixing' ? $t('aiFixing') : $phase === 'retry' ? $t('aiRetry') : $phase === 'connecting' ? $t('aiConnecting') : $t('aiThinking')}</span><span class="dots">●●●</span>{/if}</span>
        {#if $g.usage}<span class="counter">{$g.usage.out} tok</span>{/if}
        {#if bare}<button class="nkBtn" title={$t('aiNikudAllTitle', { n: bare })} onclick={vocalizeOut} disabled={working}>נ׳ {$t('aiNikudAll')} <span class="n">{bare}</span></button>{/if}
        {#if $g.prev && !lyricRun}<button class="nkBtn prev" title={$t('aiPrevTitle')} onclick={swapPrev}>↩ {$t('aiPrev')}</button>{/if}
        <Button size="sm" variant="ghost" icon="copy" title={$t('copyLyrics')} onclick={copyOut} />
        <Button size="sm" variant="ghost" icon="x" title={$t('clear')} onclick={clearOut} disabled={!!lyricRun} />
      </div>

      {#if $g.outMode === 'wild' && (wild.title || wild.style)}
        <div class="wildhd">
          {#if wild.title}<div class="wt">{wild.title}</div>{/if}
          {#if wild.style}<div class="ws mono">{wild.style}</div>{/if}
        </div>
      {/if}
      <div class="boxWrap">
        <pre class="box" class:dim={nikudBusy} dir="auto">{shown}</pre>
        {#if nikudBusy}
          <div class="nkBanner"><span class="spin"></span><span>{$t('aiNikudBanner')}</span>{#if mine.prog}<span class="mono">{mine.prog}</span>{/if}</div>
        {/if}
      </div>

      {#if fixBusy}
        <SunoFixPanel busy={true} />
      {:else if !lyricRun && $g.output && ($g.outMode === 'song' || $g.outMode === 'wild')}
        <SunoFixPanel info={$g.fix} disabled={working} text={shown} onRun={fixOut} onRevert={revertFix} />
      {/if}
      {#if !lyricRun && $g.output}
        <div class="apply">
          {#if $g.outMode === 'song' || $g.outMode === 'wild'}
            <Button variant="primary" icon="check" onclick={() => applyLyrics(true)}>{$t('aiReplace')}</Button>
            <Button icon="plus" onclick={() => applyLyrics(false)}>{$t('aiAppend')}</Button>
            {#if $g.outMode === 'wild' && wild.style}<Button variant="ghost" onclick={applyStyle}>{$t('aiApplyStyle')}</Button>{/if}
            <Button variant="ghost" icon="undo" onclick={() => run($g.outMode)} disabled={working}>{$t('aiAgain')}</Button>
          {:else if $g.outMode === 'style'}
            <Button variant="primary" icon="check" onclick={applyStyle}>{$t('aiApplyStyle')}</Button>
          {/if}
        </div>
      {/if}
    </section>
  {/if}
  </div>
</div>

<style>
  .tab { padding: 14px 14px 28px; display: flex; flex-direction: column; gap: 14px; }
  .tab.wide { display: grid; grid-template-columns: minmax(0, 1fr) minmax(300px, 380px); gap: 22px; align-items: start; padding: 18px 22px 32px; max-width: 1500px; margin: 0 auto; }
  .tab.wide.solo { grid-template-columns: minmax(0, 920px); justify-content: center; }
  .tab.wide.solo .result { display: none; }
  .tab.wide .grid { grid-template-columns: repeat(4, 1fr); }
  .tab.wide textarea.field { min-height: 120px; font-size: var(--fs-lg); }
  .tab.wide .box { font-size: var(--fs-sm); }
  .tab.wide .result { position: sticky; top: 14px; display: flex; flex-direction: column; gap: 10px; }
  .tab.wide .out { border-top: none; padding-top: 0; }
  .tab.wide .box { max-height: calc(100dvh - var(--top-h) - var(--export-h) - 150px); }
  .placeholder { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 60px 20px; color: var(--tx2); text-align: center; font-size: var(--fs-sm); line-height: 1.6; border: 1px dashed var(--line2); border-radius: var(--r3); }
  .result:empty { display: none; }
  .brief { display: flex; flex-direction: column; gap: 8px; }
  .ideaHd { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .ideaTools { display: flex; gap: 6px; align-items: center; }
  .clrBtn { padding: 5px 11px; border-radius: 999px; font-size: var(--fs-xs); font-weight: 700; color: var(--tx1); background: var(--bg2); border: 1px solid var(--line); white-space: nowrap; }
  .clrBtn:hover { color: var(--err); border-color: color-mix(in srgb, var(--err) 45%, transparent); }
  .ideaBtn { padding: 5px 11px; border-radius: 999px; font-size: var(--fs-xs); font-weight: 700; color: var(--warn); background: color-mix(in srgb, var(--warn) 12%, transparent); border: 1px solid color-mix(in srgb, var(--warn) 40%, transparent); white-space: nowrap; }
  .ideaBtn:hover:not(:disabled) { background: color-mix(in srgb, var(--warn) 22%, transparent); }
  .ideas { list-style: none; display: flex; flex-direction: column; gap: 6px; }
  .ideas button { width: 100%; display: flex; gap: 10px; align-items: flex-start; text-align: start; padding: 9px 12px; border-radius: var(--r2); background: var(--bg2); border: 1px solid var(--line); font-size: var(--fs-sm); line-height: 1.5; color: var(--tx0); }
  .ideas button:hover { border-color: var(--warn); background: color-mix(in srgb, var(--warn) 8%, var(--bg2)); }
  .ideas .n { flex-shrink: 0; width: 20px; height: 20px; border-radius: 50%; display: grid; place-items: center; font-size: 11px; font-weight: 700; background: var(--bg3); color: var(--tx1); }
  label { font-size: var(--fs-sm); font-weight: 700; color: var(--tx1); }
  textarea.field { font-size: var(--fs-md); line-height: 1.55; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .f { display: flex; flex-direction: column; gap: 3px; font-size: 11px; font-weight: 600; color: var(--tx2); }
  .f select { padding: 7px 8px; font-size: var(--fs-xs); }
  .opts, .mix { display: flex; flex-direction: column; gap: 6px; padding: 8px 10px; background: var(--bg2); border-radius: var(--r2); border: 1px solid var(--line); }
  .mix.on { border-color: var(--accent-bd); }
  .mixhd { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .mixbtns { display: flex; gap: 10px; }
  .chk { display: flex; align-items: center; gap: 6px; font-size: var(--fs-xs); font-weight: 600; color: var(--tx1); cursor: pointer; min-width: 0; }
  .chk.big { font-size: var(--fs-sm); color: var(--tx0); }
  .chk span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 10px; }
  .chk input { accent-color: var(--accent); }
  .lyrHd { margin-top: 6px; font-size: var(--fs-sm); font-weight: 800; color: var(--tx0); padding-bottom: 2px; border-bottom: 1px solid var(--line); }
  .artTag { font-size: 11px; padding: 2px 8px; border-radius: 999px; background: var(--accent-bg); color: var(--accent); border: 1px solid var(--accent-bd); }
  .tagIn { flex: 1; padding: 4px 8px; font-size: 11px; font-family: var(--font-mono); min-width: 0; }
  .tagSave { font-size: 13px; padding: 2px 6px; border-radius: var(--r1); border: 1px solid var(--line); background: var(--bg2); }
  .tagSave:disabled { opacity: .35; }
  .tagList { display: flex; flex-wrap: wrap; gap: 5px; padding-inline-start: 22px; }
  .tagChip { display: inline-flex; align-items: center; border-radius: 999px; border: 1px solid var(--line); background: var(--bg2); font-family: var(--font-mono); font-size: 11px; direction: ltr; overflow: hidden; }
  .tagChip.on { border-color: var(--accent); background: var(--accent-bg); color: var(--accent); }
  .tagChip .pick { padding: 3px 9px; }
  .tagChip .x { padding: 3px 7px; color: var(--tx2); border-inline-start: 1px solid var(--line); }
  .tagChip .x:hover { color: var(--err); }
  .linkBtn { font-size: var(--fs-xs); font-weight: 700; color: var(--accent); white-space: nowrap; }
  .linkBtn.dim { color: var(--tx2); }
  .hint { font-size: 11px; line-height: 1.45; }
  .tot { font-size: 10px; color: var(--tx1); white-space: nowrap; }
  .mrow3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 4px; }
  .mrow3 .field { padding: 6px 7px; font-size: 11px; min-width: 0; }
  .f.wide { grid-column: 1 / -1; }
  .brow { display: grid; grid-template-columns: 1fr 44px 92px 24px 24px 24px; gap: 3px; align-items: center; }
  .brow .field { padding: 5px 6px; font-size: 11px; min-width: 0; }
  .brow .name { direction: ltr; }
  .brow .bars { text-align: center; }
  .ib { width: 24px; height: 26px; border-radius: var(--r1); display: grid; place-items: center; color: var(--tx2); }
  .ib:hover:not(:disabled) { background: var(--bg3); color: var(--tx0); }
  .ib.del:hover { color: var(--err); }
  .mixrow { display: grid; grid-template-columns: 52px 1fr 1fr; gap: 4px; align-items: center; }
  .mixrow .field { padding: 6px 6px; font-size: 11px; min-width: 0; }
  .slot { font-size: 11px; font-weight: 700; color: var(--tx1); }
  .model { display: flex; align-items: center; gap: 4px; font-size: var(--fs-xs); color: var(--tx2); font-weight: 600; }
  .model button { padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 700; color: var(--tx2); border: 1px solid var(--line); }
  .model button.on { color: var(--accent); background: var(--accent-bg); border-color: var(--accent-bd); }
  .actions { display: flex; flex-wrap: wrap; gap: 6px; }
  .grow { flex: 1; }
  .err { display: flex; align-items: center; gap: 6px; color: var(--err); font-size: var(--fs-sm); background: color-mix(in srgb, var(--err) 10%, transparent); border: 1px solid color-mix(in srgb, var(--err) 30%, transparent); border-radius: var(--r2); padding: 8px 10px; line-height: 1.4; }
  .out { display: flex; flex-direction: column; gap: 8px; border-top: 1px solid var(--line); padding-top: 12px; }
  .hd { display: flex; align-items: center; gap: 8px; }
  .lbl { flex: 1; font-size: var(--fs-sm); font-weight: 700; color: var(--tx1); }
  .ph { font-weight: 500; color: var(--accent); margin-inline-start: 6px; font-size: var(--fs-xs); }
  .dots { color: var(--accent); font-size: 8px; letter-spacing: 2px; animation: pulse 1s infinite; }
  @keyframes pulse { 50% { opacity: .3; } }
  .err .detail { display: block; margin-top: 3px; font-size: 11px; opacity: .75; direction: ltr; text-align: start; word-break: break-word; }
  .boxWrap { position: relative; }
  .box.dim { opacity: .45; }
  .nkBanner { position: absolute; inset: auto 0 0 0; margin: 0 10px 10px; display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-radius: var(--r2); background: var(--bg1); border: 1px solid var(--accent); color: var(--tx0); font-weight: 700; font-size: var(--fs-sm); box-shadow: var(--shadow); }
  .spin { width: 14px; height: 14px; border-radius: 50%; border: 2px solid var(--accent); border-top-color: transparent; animation: spin .8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .nkBtn { display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border-radius: 999px; font-size: var(--fs-xs); font-weight: 700; color: var(--warn); background: color-mix(in srgb, var(--warn) 12%, transparent); border: 1px solid color-mix(in srgb, var(--warn) 40%, transparent); }
  .nkBtn .n { font-size: 10px; padding: 0 5px; border-radius: 999px; background: var(--warn); color: var(--bg0); }
  .box { background: var(--bg2); border: 1px solid var(--line); border-radius: var(--r2); padding: 12px 14px; font-family: var(--font-ui); font-size: var(--fs-md); line-height: 1.7; white-space: pre-wrap; word-break: break-word; max-height: 50vh; overflow: auto; min-height: 60px; }
  .wildhd { display: flex; flex-direction: column; gap: 4px; }
  .wt { font-size: var(--fs-lg); font-weight: 700; }
  .ws { font-size: 11px; color: var(--tx1); direction: ltr; text-align: left; }
  .cover { display: flex; flex-direction: column; gap: 8px; }
  .cv { border: 1px solid var(--line); border-radius: var(--r2); background: var(--bg2); padding: 8px 10px; display: flex; flex-direction: column; gap: 4px; }
  .cv.main { border-color: var(--accent-bd); background: var(--accent-bg); }
  .cvhd { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .cvhd .lbl { font-size: var(--fs-xs); font-weight: 700; color: var(--tx1); }
  .cpy { display: inline-flex; align-items: center; gap: 4px; font-size: var(--fs-xs); font-weight: 700; color: var(--accent); padding: 3px 8px; border-radius: 999px; background: var(--bg1); border: 1px solid var(--line); }
  .cpy:hover { border-color: var(--accent); }
  .cvtext { font-family: var(--font-ui); font-size: var(--fs-sm); line-height: 1.55; white-space: pre-wrap; word-break: break-word; text-align: start; }
  .small { font-size: var(--fs-xs); line-height: 1.5; }
  .titles { list-style: none; display: flex; flex-direction: column; gap: 4px; }
  .titles button { width: 100%; text-align: start; padding: 8px 12px; border-radius: var(--r2); background: var(--bg2); border: 1px solid var(--line); font-size: var(--fs-md); }
  .titles button:hover:not(:disabled) { border-color: var(--accent-bd); color: var(--accent); }
  .titles button:disabled { opacity: .55; }
  .apply { display: flex; flex-wrap: wrap; gap: 6px; }
</style>
