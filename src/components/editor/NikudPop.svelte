<script>
  import { untrack } from 'svelte';
  /**
   * What opens on a word that is pressed: the other ways to write it, and the nikud of the letter that was pressed.
   * Props: ta (textarea), hit: { word (from wordAt), letter (from letterAtCaret, or null) }, onwrite(), onclose().
   * dock: a finger pressed it. The panel then stays at the bottom (or over the other half of an open Fold), so the song is
   * seen above it and the next word can be pressed at once; ontype() opens the keyboard. onword({a,b}): where the word is.
   */
  import { VOWELS, HATAFS, compose, writeMarks, caretCoords, letterAtCaret, isGuttural, isShin, isVav, canDagesh } from '../../lib/hebrew/letterNikud.js';
  import { wordAt, sourceOf, formsOf, readings, isBare, everywhere } from '../../lib/hebrew/wordForms.js';
  import { chooseForm } from '../../lib/songTools.js';
  import { pick as remember, pickedAll } from '../../lib/hebrew/say.js';
  import { stripNikud } from '../../lib/hebrew/nikud.js';
  import { song, actions } from '../../lib/song.js';
  import { isPhone } from '../../lib/ui.js';
  import { toast } from '../../lib/toast.js';
  import { dialog } from '../../lib/dialog.js';
  import { lang, t } from '../../lib/i18n.js';

  let { ta, hit: initial, onclose, onwrite, dock = false, ontype, onword } = $props();
  let word = $state(null), hit = $state(null), src = $state(null), start = $state(''), reads = $state([]), waiting = $state(false);
  let tab = $state('word');                    // on a phone: 'word' | 'letter', one at a time
  let turn = 0;
  const nfc = s => s.normalize('NFC');

  /** look at the word again: it was pressed, or a letter in it was changed */
  function look(w, first = w.text) {
    word = w; start = first;
    src = sourceOf(w.text, Math.max(0, (hit ? hit.index : ta.selectionStart) - w.a), $song.sections.map(x => x.text || '').join('\n'));
    const mine = ++turn, v = ta.value, from = v.lastIndexOf('\n', w.a - 1) + 1, to = (v.indexOf('\n', w.b) + 1 || v.length + 1) - 1;
    reads = []; waiting = true;
    readings(v.slice(from, w.a) + src.pre, src.base, src.post + v.slice(w.b, to)).then(r => { if (mine === turn) { reads = r; waiting = false; } });
  }
  $effect.pre(() => { const i = initial; untrack(() => { hit = i.letter; look(i.word); }); });
  $effect(() => () => { turn++; });
  $effect(() => { if (word) onword?.({ a: word.a, b: word.b }); });
  const split = $derived(dock || $isPhone);          // the word and the letter in turns

  /* a word without nikud takes the likeliest reading as what its forms are made from */
  const bare = $derived(!!src && isBare(src.base));
  const base = $derived((bare && reads[0]) || src?.base || '');
  const full = x => nfc(src.pre + x + src.post);
  const rows = $derived.by(() => {
    if (!src) return [];
    const own = [...new Set([full(src.base), ...pickedAll(start)])];
    const list = base ? formsOf(base).map(r => ({ id: r.id, list: r.list.map(full) })) : [];
    if (src.pre || src.post) list.unshift({ id: 'join', list: [start.replaceAll('-', ''), start.replaceAll('-', ' ')] });
    const seen = new Set([...own, ...list.flatMap(r => r.list)].map(nfc)), more = [];
    for (const x of [full(stripNikud(src.base)), ...reads.map(full)]) if (!seen.has(nfc(x))) { seen.add(nfc(x)); more.push(x); }
    if (more.length) list.push({ id: 'read', list: more });       // last: it comes later, and must not move what is being pressed
    // the way it is written now, when it is none of them
    const first = seen.has(nfc(start)) ? own : [...own, start];
    return [{ id: 'own', list: first }, ...list];
  });
  const more = $derived(!word || nfc(word.text) === nfc(start) ? 0 : $song.sections.reduce((n, x) => n + everywhere(x.text, start, '').n, 0));

  function write(form) {
    if (nfc(form) === nfc(word.text)) return;
    const was = word.text, letters = s => [...s].filter(c => /[א-ת]/.test(c)), v = ta.value;
    const nth = hit ? letters(v.slice(word.a, hit.index)).length : -1, same = letters(was).join('') === letters(form).join('');
    chooseForm(was, form, { word: src.pre || src.post ? '' : nfc(src.base), words: [full(src.base), ...pickedAll(start)], keep: !rows.some(r => (r.id === 'read' || r.id === 'own') && r.list.some(x => nfc(x) === nfc(form))) });
    onwrite?.();
    ta.setRangeText(form, word.a, word.b, 'end');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    word = { a: word.a, b: word.a + form.length, text: form };
    // the letter that was pressed, where it is now
    let at = -1, k = -1;
    if (hit) for (let i = 0; i < form.length; i++) if (/[א-ת]/.test(form[i]) && (++k === nth ? same || form[i] === hit.letter : false)) { at = i; break; }
    hit = at < 0 ? null : letterAtCaret(ta.value, word.a + at + 1);
    if (!hit) tab = 'word';
    ta.focus();
  }
  /** the same word in the rest of the song too */
  function all() {
    const to = word.text, items = $song.sections.map(x => ({ id: x.id, was: x.text || '', text: everywhere(x.text, start, to).text })).filter(x => x.text !== x.was), n = more;
    onclose();
    actions.putTexts(items);
    toast($t('wfAllDone', { n }), 'success');
  }

  const pos = $derived.by(() => {
    if (!ta || !word) return { top: 0, left: 0 };
    const c = caretCoords(ta, word.a);
    return { top: ta.offsetTop + c.top + c.height + 4, left: ta.offsetLeft + c.left };
  });

  /* near the bottom of the screen: bring all of it into view. A moment later, and not under the mouse of a double click */
  let box = $state(null), moved = 0;
  $effect(() => {
    if (dock) return;
    pos; rows.length;
    const id = setTimeout(() => {
      if (!box) return;
      const y = box.getBoundingClientRect().top;
      box.scrollIntoView({ block: 'nearest' });
      if (Math.abs(box.getBoundingClientRect().top - y) > 4) moved = Date.now();
    }, 400);
    return () => clearTimeout(id);
  });
  /* the panel at the bottom: beside the song when there is room there, and the word always in the part that is seen */
  let side = $state(''), sized = $state(0);
  function scroller() { let x = ta.parentElement; while (x && x !== document.body && !/auto|scroll/.test(getComputedStyle(x).overflowY)) x = x.parentElement; return x; }
  $effect(() => {
    if (!dock || !box) return;
    moved = Date.now();
    const list = scroller();
    const place = () => {
      untrack(() => sized++);
      const s = ta.closest('.song')?.getBoundingClientRect(), W = document.documentElement.clientWidth;
      side = s && Math.max(s.left, W - s.right) >= 340 ? (s.left > W - s.right ? `left:0; width:${s.left}px` : `left:${s.right}px; width:${W - s.right}px`) : 'left:0; width:100%';
    };
    place(); addEventListener('resize', place);
    return () => { removeEventListener('resize', place); if (list) list.style.paddingBottom = ''; };
  });
  $effect(() => {
    if (!dock || !box) return;
    side; sized; initial;
    const id = setTimeout(() => {
      if (!box || !ta?.isConnected) return;
      const list = scroller();
      if (!list) return;
      const l = list.getBoundingClientRect(), b = box.getBoundingClientRect(), under = b.left < l.right - 4 && b.right > l.left + 4;
      const end = under ? Math.min(l.bottom, b.top) : l.bottom, c = caretCoords(ta, untrack(() => word.a)), y = ta.getBoundingClientRect().top + c.top;
      list.style.paddingBottom = under ? Math.max(0, l.bottom - b.top) + 'px' : '';
      if (y < l.top + 8) list.scrollTop -= l.top + 8 - y;
      else if (y + c.height * 3 > end) list.scrollTop += Math.min(y + c.height * 3 - end, y - l.top - 8);
    }, 60);
    return () => clearTimeout(id);
  });
  const history = (node, on) => (on ? dialog(node, { close: () => onclose(), aside: true }) : undefined);
  const tooSoon = e => { if (Date.now() - moved < 300) { e.stopPropagation(); e.preventDefault(); } };

  const letterBase = $derived(hit && { dagesh: hit.dagesh, shin: hit.shin, sin: hit.sin, other: hit.other });
  const glyph = m => hit.letter + m;
  const nm = v => ($lang === 'he' ? v.name : v.en);

  function mark(marks) {
    const now = word.text, were = [...new Set([...(nfc(full(src.base)) === nfc(now) ? [] : [full(src.base)]), ...pickedAll(now)])];
    onwrite?.(); hit = writeMarks(ta, hit, marks);
    const w = wordAt(ta.value, hit.index + 1);
    // a letter of a form that was picked: the word it was is still the way back
    if (w && were.length) { remember(w.text, were); look(w, start); } else if (w) look(w);
    ta.focus();
  }
  const set = patch => mark(compose({ ...letterBase, vowel: hit.vowel, ...patch }));
  const clear = () => mark('');

  // shuruk = vav + dagesh, offered as a vowel for vav
  const vowels = $derived(isVav(hit.letter)
    ? [...VOWELS.filter(v => v.ch !== 'ֻ'), { ch: 'וֹ', name: 'חולם מלא', en: 'holam male', special: 'holam' }, { ch: 'וּ', name: 'שורוק', en: 'shuruk', special: 'shuruk' }]
    : VOWELS);
  function pick(v) {
    if (v.special === 'shuruk') return set({ vowel: '', dagesh: true });
    if (v.special === 'holam') return set({ vowel: 'ֹ', dagesh: false });
    set({ vowel: v.ch, ...(isVav(hit.letter) ? { dagesh: false } : {}) });
  }
  const isOn = v => v.special === 'shuruk' ? (hit.dagesh && !hit.vowel) : v.special === 'holam' ? (hit.vowel === 'ֹ') : (hit.vowel === v.ch && !(isVav(hit.letter) && hit.dagesh && !v.ch));
</script>

<div class="pop" class:dock bind:this={box} use:history={dock} style={dock ? side : `top:${pos.top}px; left:${Math.max(4, Math.min(pos.left - 160, (ta?.clientWidth || 400) - 340))}px`}
     role="dialog" tabindex="-1" onclickcapture={tooSoon} aria-label={$t('wfTitle')} onmousedown={e => e.preventDefault()} onkeydown={e => { if (e.key === 'Escape') onclose(); }}>
  <div class="hd">
    <span class="big" dir="auto">{word?.text}</span>
    {#if split && hit}
      <span class="tabs"><button class:on={tab === 'word'} aria-pressed={tab === 'word'} onclick={() => (tab = 'word')}>{$t('wfWord')}</button><button class:on={tab === 'letter'} aria-pressed={tab === 'letter'} onclick={() => (tab = 'letter')}>{$t('wfLetter')} {hit.letter}</button></span>
    {:else}<span class="lbl">{$t('wfTitle')}</span>{/if}
    {#if dock}<button class="type" onclick={ontype}>{$t('wfType')}</button>{/if}
    <button class="x" onclick={onclose} title={$t('wfClose')} aria-label={$t('wfClose')}>✕</button>
  </div>
  {#if !split || tab === 'word' || !hit}
    <div class="forms">
      {#each rows as r (r.id)}
        <div class="f"><span class="fl">{$t('wf_' + r.id)}</span><span class="fs">
          {#each r.list as x (x)}<button class="w" class:la={r.id === 'latin'} class:on={nfc(x) === nfc(word.text)} aria-pressed={nfc(x) === nfc(word.text)} dir={r.id === 'latin' ? 'ltr' : 'rtl'} onclick={() => write(x)}>{x}</button>{/each}
        </span></div>
      {/each}
      {#if waiting}<span class="lbl">{$t('wfWait')}</span>{/if}
      {#if more}<button class="all" onclick={all}>{$t('wfAll', { n: more })}</button>{/if}
    </div>
  {/if}
  {#if hit && (!split || tab === 'letter')}
  {#if !split}<span class="lbl sep">{$t('nikudPopTitle')}: <b>{glyph(hit.marks)}</b></span>{/if}
  <div class="row">
    {#each vowels as v}
      <button class="k" class:on={isOn(v)} title={nm(v)} onclick={() => pick(v)}>
        <span class="g">{v.special ? v.ch : glyph(compose({ ...letterBase, vowel: v.ch }))}</span><span class="n">{nm(v)}</span>
      </button>
    {/each}
  </div>
  {#if isGuttural(hit.letter)}
    <div class="row">
      {#each HATAFS as v}
        <button class="k" class:on={hit.vowel === v.ch} title={nm(v)} onclick={() => set({ vowel: v.ch })}>
          <span class="g">{glyph(compose({ ...letterBase, vowel: v.ch }))}</span><span class="n">{nm(v)}</span>
        </button>
      {/each}
    </div>
  {/if}
  <div class="row">
    {#if canDagesh(hit.letter)}
      <button class="k" class:on={hit.dagesh} onclick={() => set({ dagesh: !hit.dagesh })}>
        <span class="g">{glyph(compose({ ...letterBase, vowel: hit.vowel, dagesh: !hit.dagesh }))}</span><span class="n">{$lang === 'he' ? 'דגש' : 'dagesh'}</span>
      </button>
    {/if}
    {#if isShin(hit.letter)}
      <button class="k" class:on={hit.shin} onclick={() => set({ shin: !hit.shin, sin: false })}><span class="g">{glyph(compose({ ...letterBase, vowel: hit.vowel, shin: true, sin: false }))}</span><span class="n">{$lang === 'he' ? 'שׁין' : 'shin'}</span></button>
      <button class="k" class:on={hit.sin} onclick={() => set({ sin: !hit.sin, shin: false })}><span class="g">{glyph(compose({ ...letterBase, vowel: hit.vowel, sin: true, shin: false }))}</span><span class="n">{$lang === 'he' ? 'שׂין' : 'sin'}</span></button>
    {/if}
    <button class="k del" onclick={clear}><span class="g">{hit.letter}</span><span class="n">{$t('kbdDelete')}</span></button>
  </div>
  {/if}
</div>

<style>
  .pop {
    position: absolute; z-index: 40; width: 340px; max-width: calc(100% - 8px);
    padding: 8px; border-radius: var(--r2); background: var(--bg1); border: 1px solid var(--line2); box-shadow: var(--shadow);
    display: flex; flex-direction: column; gap: 5px; direction: rtl;
  }
  .hd { display: flex; align-items: center; gap: 8px; }
  .big { font-size: 26px; line-height: 1.1; font-family: 'David Libre', 'Frank Ruehl CLM', 'Noto Serif Hebrew', serif; color: var(--accent); min-width: 28px; text-align: center; }
  .big { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .forms { display: flex; flex-direction: column; gap: 5px; }
  .f { display: flex; align-items: baseline; gap: 6px; }
  .fl { flex: 0 0 62px; font-size: var(--fs-2xs); color: var(--tx2); }
  .fs { display: flex; flex-wrap: wrap; gap: 4px; min-width: 0; }
  .w { padding: 3px 9px; border-radius: var(--r1); border: 1px solid var(--line); background: var(--bg2); color: var(--tx0); font-size: 18px; line-height: 1.35; overflow-wrap: anywhere; }
  .w.la { font-size: var(--fs-sm); font-family: var(--font-ui); }
  .w:hover { border-color: var(--accent); }
  .w.on { border-color: var(--accent); background: var(--accent-bg); color: var(--accent); }
  .all { align-self: flex-start; padding: 5px 12px; border-radius: var(--pill); font-size: var(--fs-xs); font-weight: 800; color: var(--accent); background: var(--accent-bg); border: 1px solid var(--accent-bd); }
  .sep { flex: none; border-top: 1px dashed var(--line2); padding-top: 6px; }
  .sep b { font-size: 18px; color: var(--accent); }
  .fl, .tabs button { unicode-bidi: plaintext; } .fl { text-align: right; }
  .tabs { flex: 1; display: flex; gap: 4px; }
  .tabs button { padding: 5px 12px; border-radius: var(--pill); font-size: var(--fs-xs); font-weight: 700; color: var(--tx2); border: 1px solid var(--line); }
  .tabs button.on { color: var(--accent); background: var(--accent-bg); border-color: var(--accent-bd); }
  .lbl { flex: 1; font-size: var(--fs-2xs); color: var(--tx2); }
  .x { color: var(--tx2); padding: 2px 6px; }
  .row { display: flex; flex-wrap: wrap; gap: 3px; }
  .k {
    display: flex; flex-direction: column; align-items: center; min-width: 40px; padding: 2px 4px;
    border-radius: var(--r1); border: 1px solid var(--line); background: var(--bg2); color: var(--tx0);
    font-family: 'David Libre', 'Frank Ruehl CLM', 'Noto Serif Hebrew', serif;
  }
  .k:hover { border-color: var(--accent); color: var(--accent); }
  .k.on { border-color: var(--accent); background: var(--accent-bg); color: var(--accent); }
  .g { font-size: 22px; line-height: 1.2; }
  .n { font-size: 9px; font-family: var(--font-ui); color: var(--tx2); white-space: nowrap; }
  .del { color: var(--err); }
  .type { flex: none; padding: 5px 12px; border-radius: var(--pill); font-size: var(--fs-xs); font-weight: 700; color: var(--tx1); border: 1px solid var(--line); }
  @media (max-width: 768px) { .pop { max-height: 52vh; overflow-y: auto; overscroll-behavior: contain; } .hd { position: sticky; top: -8px; z-index: 1; margin: -8px 0 0; padding: 8px 0 4px; background: var(--bg1); } .w { padding: 6px 11px; } .x { padding: 8px 12px; } .k { min-width: 44px; } .g { font-size: 24px; } }
  /* pressed with a finger. One height for every word, so nothing moves under the finger */
  .pop.dock {
    position: fixed; top: auto; bottom: 0; z-index: 200; max-width: none; height: min(400px, 48dvh); max-height: none; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y;
    padding: 0 12px calc(10px + env(safe-area-inset-bottom, 0px)); gap: 8px; border-radius: 12px 12px 0 0; border-width: 1px 0 0;
  }
  .dock .hd { position: sticky; top: 0; z-index: 1; margin: 0 -12px; padding: 6px 4px 6px 12px; padding-inline: 12px 4px; background: var(--bg1); border-bottom: 1px solid var(--line); flex: none; }
  .dock .big { flex: 0 1 auto; min-width: 0; }
  .dock .tabs { justify-content: center; }
  .dock .tabs button, .dock .type, .dock .all { min-height: 40px; }
  .dock .x { min-width: 44px; min-height: 44px; }
  .dock .forms { gap: 8px; }
  .dock .fs { gap: 6px; }
  .dock .w { min-height: 44px; min-width: 48px; padding: 4px 13px; font-size: 20px; }
  .dock .w:hover:not(.on), .dock .k:hover:not(.on) { border-color: var(--line); color: var(--tx0); }
  .dock .w.la { font-size: 16px; }
  .dock .row { gap: 6px; }
  .dock .k { min-width: 50px; min-height: 52px; }
  .dock .n { font-size: 11px; }
  /* half a screen, next to Suno: the labels give their room to the forms */
  @media (max-height: 520px) {
    .pop.dock { height: 50dvh; }
    .dock .forms { flex-flow: row wrap; gap: 6px; }
    .dock .f, .dock .fs { display: contents; }
    .dock .fl { display: none; }
    .dock .hd { padding-block: 2px; }
    .dock .w { padding: 2px 11px; min-height: 42px; }
  }
</style>
