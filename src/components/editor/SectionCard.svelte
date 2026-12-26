<script module>
  /* what was asked for in an empty section, kept while this side of the screen is taken down */
  const hints = {};

  /* is the user typing on the phone's keyboard now? It makes the page smaller; but not when it covers the other app of a split
     screen, or floats: then someone who wrote something a moment ago is typing */
  const board = () => { const v = window.visualViewport; return !!v && window.innerHeight - v.height * v.scale > 110; };
  let last = 0, seen = false;
  const typed = (start = false) => { last = Date.now(); if (start) seen = false; if (board()) seen = true; };
  globalThis.visualViewport?.addEventListener('resize', () => { if (board()) seen = true; });
  const isTyping = () => { const a = document.activeElement; return !!a?.matches('textarea, input') && a.inputMode !== 'none' && (board() || (!seen && Date.now() - last < 15000)); };
</script>

<script>
  import { untrack } from 'svelte';
  import { song, actions } from '../../lib/song.js';
  import { activeSectionId } from '../../lib/ui.js';
  import { sectionColor } from '../../lib/sections.js';
  import { sectionLabel } from '../../lib/strip.js';
  import { lang, design, t } from '../../lib/i18n.js';
  import Button from '../ui/Button.svelte';
  import WordTools from './WordTools.svelte';
  import NikudKeyboard from './NikudKeyboard.svelte';
  import HomographBar from './HomographBar.svelte';
  import { kbdFor } from '../../lib/ui.js';
  import NikudPop from './NikudPop.svelte';
  import { letterAtCaret } from '../../lib/hebrew/letterNikud.js';
  import { wordAt } from '../../lib/hebrew/wordForms.js';
  import { synMarks, markRuns } from '../../lib/synonyms.js';
  import { runSection, arrangeSection, sectionRun, stopSection } from '../../lib/sectionWrite.js';
  import { busy } from '../../lib/ai.js';
  import { passBusy } from '../../lib/sectionPass.js';
  import { toast } from '../../lib/toast.js';
  import { errMsg } from '../../lib/aiError.js';

  let { sec, index, total } = $props();
  let ta = $state(null);
  let editingName = $state(false);
  let pop = $state.raw(null);    // { word, letter } that was pressed
  let popText = $state('');      // the text its positions belong to
  let popWrites = false;         // the next input event comes from the popover itself
  let popNode = $state(null);

  /* a finger: pressing a word is for fixing it while the song plays, so the phone's keyboard stays down (it takes half of the
     screen) until "type" is pressed, or a place with no word in it. While the user is typing, a press only moves the caret.
     The layout changes only after the press was read (onTaClick), or the text would move from under the finger */
  let quiet = $state(false), finger = false, typing = false, lit = $state.raw(null);
  function onPointer(e) { finger = e.pointerType === 'touch' || e.pointerType === 'pen'; typing = finger && ($kbdFor === sec.id || isTyping()); }
  function onPress() {                                 // (a finger that only scrolls does not get here)
    document.addEventListener('click', late, { once: true, capture: true });
    ta.inputMode = finger && !typing ? 'none' : '';
    if (!active) quiet = finger && !typing;
  }
  const loud = () => { pop = null; quiet = false; ta.inputMode = ''; };
  function type(at) {
    const a = ta.selectionStart, b = ta.selectionEnd;
    loud(); typed(true);
    ta.blur(); ta.focus({ preventScroll: true });      // (the keyboard opens when a field is entered)
    if (a !== b) ta.setSelectionRange(a, b); else if (at != null) ta.setSelectionRange(at, at);
    try { navigator.virtualKeyboard?.show(); } catch {}
  }

  /* a click on a Hebrew word → the ways to write it, and the nikud of the letter */
  function onTaClick() {
    if (!ta || run) return;
    const v = ta.value, i = ta.selectionStart, was = pop;
    if (ta.selectionStart !== ta.selectionEnd) { if (finger) loud(); else pop = null; return; }
    quiet = finger && !typing;
    if (typing) { pop = null; return; }
    const word = wordAt(v, i);
    if (!word) { pop = null; if (finger && !was) type(); return; }
    const letter = letterAtCaret(v, i);
    popText = v; pop = { word, letter: letter && letter.index >= word.a && letter.index < word.b ? letter : null };
  }
  /* the tools of the section above close when this one is entered, and the text may move from under the mouse: the click then lands beside it */
  const late = e => { if (e.target !== ta && document.activeElement === ta) onTaClick(); };
  function onDocDown(e) { if (pop && popNode && !popNode.contains(e.target) && e.target !== ta) pop = null; }
  $effect(() => { document.addEventListener('mousedown', onDocDown); return () => document.removeEventListener('mousedown', onDocDown); });
  const focus = node => { node.focus(); node.select(); };

  const color = $derived(sectionColor(sec.name));
  const active = $derived($activeSectionId === sec.id);
  const label = $derived(sectionLabel(sec.name, $lang));
  const lines = $derived((sec.text || '').split('\n').filter(l => l.trim()).length);
  /* words swapped by "fresh words": shown while the text is still the one they were marked on */
  const marks = $derived($synMarks[sec.id]?.text === sec.text ? markRuns(sec.text, $synMarks[sec.id].ranges) : null);

  /* an empty sung section offers "write it": Claude writes it to fit the song and its Style */
  /* a Hebrew line whose first word is in English letters still reads from the right */
  const mixed = $derived(sec.dir !== 'ltr' && (view || '').split('\n').some(l => /^[^A-Za-z\u05d0-\u05ea[]*[A-Za-z]/.test(l) && /[\u05d0-\u05ea]/.test(l)));
  const empty = $derived(!(sec.text || '').trim());
  const instrumental = $derived(/instrumental|no vocals/i.test(sec.name));
  let hint = $state(untrack(() => hints[sec.id]) || '');
  $effect(() => { hints[sec.id] = hint; });
  async function writeIt() { if (await runSection(sec, 'write', { hint })) hint = ''; }

  /* Claude is working on this section: the new text shows here as a draft, the song keeps the words until it is done */
  const run = $derived($sectionRun?.secId === sec.id && $sectionRun.songId === $song.id ? $sectionRun : null);
  const view = $derived(run?.draft || sec.text);
  /* the text was changed by something else (a pass, a word tool, another device): the letter is not there any more */
  $effect(() => { if (!pop) lit = null; });
  $effect(() => { if (pop && (run || sec.text !== popText)) pop = null; });
  function onInput(e) {
    if (run) return;
    if (!popWrites) typed();
    if (popWrites) popText = e.target.value; else pop = null;
    popWrites = false;
    actions.setText(sec.id, e.target.value); resize();
  }

  /* 🧩 arrange: fix the section's structure (and split it into its real parts) */
  let arranging = $state(false);
  async function arrangeIt() {
    if (arranging) return;
    arranging = true;
    try {
      const r = await arrangeSection(sec);
      toast(r.parts > 1 ? $t('arrSplit', { n: r.parts }) : $t('arrDone'), 'success');
    } catch (e) {
      if (e.code === 'changed') toast($t('arrChanged'), 'error', 5000);
      else if (e.code === 'stream_lost') toast(`${$t('secLost')}. ${$t('secKept')}`, 'error', 5000);
      else if (e.code !== 'aborted') toast(errMsg(e.code), 'error', 6000);
    } finally { arranging = false; }
  }

  function resize() {
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = ta.scrollHeight + 'px';
  }
  $effect(() => { view; resize(); });
  /* the same words take other lines when the box gets another width, and when the font arrives */
  $effect(() => {
    if (!ta) return;
    let w = ta.clientWidth, off = false;
    const ro = new ResizeObserver(() => { if (ta && ta.clientWidth !== w) { w = ta.clientWidth; resize(); } });
    ro.observe(ta);
    document.fonts?.ready.then(() => { if (!off) resize(); });
    return () => { off = true; ro.disconnect(); };
  });
</script>

<article class="card" class:active class:running={run} style="--c:{color}">
  <header>
    {#if editingName}
      <input class="name mono" value={sec.name} use:focus
             onblur={e => { actions.setName(sec.id, e.target.value.trim() || sec.name); editingName = false; }}
             onkeydown={e => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') editingName = false; }} />
    {:else}
      {#if label !== sec.name}<b class="nm nx">{label}</b>{/if}
      <button class="badge mono" onclick={() => (editingName = true)} title={sec.name}>[{sec.name}]</button>
    {/if}
    <span class="meta">{lines} {$t('lines')} · {(sec.text || '').length} {$t('chars')}</span>
    {#if (!empty || arranging) && !run}
      <button class="arr" onclick={arrangeIt} disabled={arranging || $busy || !!$sectionRun || !!$passBusy} title={$t('arrTitle')}>
        {#if arranging}<span class="spin"></span> {$t('arrBusy')}{:else}<span class="emj">🧩</span> {$t('arrRun')}{/if}
      </button>
    {/if}
    <div class="acts">
      <Button variant="ghost" size="sm" title={$t('dir')} onclick={() => actions.toggleDir(sec.id)}>
        <span class="mono dir">{sec.dir === 'ltr' ? 'LTR' : 'RTL'}</span>
      </Button>
      <Button variant="ghost" size="sm" icon="arrowUp" title={$t('moveUp')} disabled={index === 0} onclick={() => actions.move(sec.id, -1)} />
      <Button variant="ghost" size="sm" icon="arrowDown" title={$t('moveDown')} disabled={index === total - 1} onclick={() => actions.move(sec.id, 1)} />
      <Button variant="ghost" size="sm" icon="trash" title={$t('remove')} onclick={() => actions.remove(sec.id)} />
    </div>
  </header>

  <div class="tawrap" class:mixed>
    {#if lit && !run}<div class="hl" dir={sec.dir} aria-hidden="true">{sec.text.slice(0, lit.a)}<mark>{sec.text.slice(lit.a, lit.b)}</mark>{sec.text.slice(lit.b)}</div>
    {:else if marks && !run}<div class="hl" dir={sec.dir} aria-hidden="true">{#each marks as r}{#if r.hit}<mark>{r.s}</mark>{:else}{r.s}{/if}{/each}</div>{/if}
    <textarea bind:this={ta} data-sec={sec.id} aria-label={label} rows={$design === 'new' ? 1 : 3} dir={sec.dir} value={view} readonly={!!run}
              placeholder={$t($design === 'new' && instrumental ? 'spMusic' : 'lyricsPlaceholder')}
              oninput={onInput}
              onclick={onTaClick}
              onpointerdown={onPointer}
              onmousedown={onPress}
              oncontextmenu={() => { if (finger) loud(); }}
              onkeydown={e => { if (pop && (e.key === 'Escape' || e.key.length === 1 || e.key === 'Backspace')) pop = null; }}
              onfocus={() => activeSectionId.set(sec.id)}></textarea>
    {#if pop}<div bind:this={popNode}>{#key quiet}<NikudPop {ta} hit={pop} dock={quiet} ontype={() => type(lit?.b)} onword={w => (lit = w)} onwrite={() => (popWrites = true)} onclose={() => (pop = null)} />{/key}</div>{/if}
  </div>
  {#if run}
    <div class="write">
      <span class="prog"><span class="spin"></span> {$t(run.step === 'nikud' ? 'aiNikud' : 'secWorking')}</span>
      <button class="wbtn stop" onclick={stopSection}>{$t('aiStop')}</button>
    </div>
  {:else if empty && !instrumental}
    <div class="write">
      <button class="wbtn" onclick={writeIt} disabled={$busy || !!$sectionRun || !!$passBusy} title={$t('secWriteTitle')}><span class="emj">✨</span> {$t('secWrite')}</button>
      <input class="hint" dir={hint ? 'auto' : undefined} aria-label={$t('secWriteHint')} bind:value={hint} placeholder={$t('secWriteHint')}
             onkeydown={e => { if (e.key === 'Enter') writeIt(); }} />
    </div>
  {/if}

  {#if !run}<HomographBar {sec} />{/if}
  {#if active && !quiet}<WordTools {sec} />{/if}
  {#if $kbdFor === sec.id && !run}<NikudKeyboard getTa={() => ta} onclose={() => kbdFor.set(null)} />{/if}
</article>

<style>
  .card {
    position: relative;
    background: var(--bg1); border: 1px solid var(--line); border-radius: var(--r3);
    border-inline-start: 3px solid var(--c); padding: 10px 14px 12px;
    transition: border-color .12s, box-shadow .12s;
  }
  .card.active { border-color: var(--line2); border-inline-start-color: var(--c); box-shadow: 0 0 0 3px color-mix(in srgb, var(--c) 12%, transparent); }
  header { display: flex; align-items: center; gap: 10px; margin-bottom: 6px; }
  .badge {
    font-size: var(--fs-xs); font-weight: 700; letter-spacing: .04em; color: var(--c);
    background: color-mix(in srgb, var(--c) 12%, transparent); border: 1px solid color-mix(in srgb, var(--c) 30%, transparent);
    padding: 3px 9px; border-radius: var(--pill); direction: ltr;
  }
  .name { font-size: var(--fs-xs); font-weight: 700; background: var(--bg2); border: 1px solid var(--accent); border-radius: var(--pill); padding: 3px 9px; width: 140px; direction: ltr; }
  .meta { font-size: var(--fs-2xs); color: var(--tx2); flex: 1; }
  .acts { display: flex; gap: 0; opacity: .55; transition: opacity .12s; }
  .card:hover .acts, .card.active .acts { opacity: 1; }
  .dir { font-size: var(--fs-3xs); font-weight: 700; }
  .tawrap { position: relative; }
  .arr { display: inline-flex; align-items: center; gap: 5px; flex-shrink: 0; padding: 3px 10px; border-radius: var(--pill); font-size: var(--fs-2xs); font-weight: 800; color: var(--accent); background: var(--accent-bg); border: 1px solid var(--accent-bd); }
  .arr:hover:not(:disabled) { border-color: var(--accent); }
  .arr:disabled { opacity: .6; }
  .write { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 4px; }
  .wbtn { display: inline-flex; align-items: center; gap: 6px; padding: 6px 14px; border-radius: var(--pill); font-size: var(--fs-xs); font-weight: 800; color: var(--accent); background: var(--accent-bg); border: 1px solid var(--accent-bd); }
  .wbtn:hover:not(:disabled) { border-color: var(--accent); }
  .wbtn:disabled { opacity: .6; }
  .wbtn.stop { color: var(--err); background: transparent; border-color: color-mix(in srgb, var(--err) 45%, transparent); }
  .prog { display: inline-flex; align-items: center; gap: 8px; font-size: var(--fs-xs); font-weight: 700; color: var(--accent); }
  .card.running { border-color: var(--accent-bd); border-inline-start-color: var(--c); }
  .card.running textarea { color: var(--tx1); }
  .hint { flex: 1; min-width: 160px; font-size: var(--fs-xs); padding: 6px 10px; border-radius: var(--pill); background: var(--bg2); border: 1px solid var(--line2); color: var(--tx0); outline: none; }
  .hint:focus { border-color: var(--accent); }
  .spin { width: 11px; height: 11px; border-radius: 50%; border: 2px solid var(--accent); border-top-color: transparent; animation: spin .8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  textarea, .hl {
    width: 100%; border: none;
    font-size: 16px; line-height: 1.85; padding: 4px 2px; min-height: 84px;
    unicode-bidi: plaintext;
  }
  .mixed :is(textarea, .hl) { unicode-bidi: isolate; }
  textarea { position: relative; display: block; background: transparent; outline: none; color: var(--tx0); }
  /* the highlight layer sits under the transparent textarea with the same text, so marks line up with the words */
  .hl {
    position: absolute; inset: 0; color: transparent; pointer-events: none;
    white-space: pre-wrap; overflow-wrap: break-word; overflow: hidden;
  }
  .hl mark { color: transparent; background: color-mix(in srgb, var(--accent) 24%, transparent); border-radius: 4px; box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 24%, transparent); }
  @media (max-width: 768px) {
    .card { padding: 8px 10px 10px; }
    .meta { display: none; }
    .acts { opacity: 1; }
  }
</style>
