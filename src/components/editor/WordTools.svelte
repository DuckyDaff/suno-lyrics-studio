<script>
  import { song, actions } from '../../lib/song.js';
  import { homographs, kbdFor } from '../../lib/ui.js';
  import { t } from '../../lib/i18n.js';
  import { toast } from '../../lib/toast.js';
  import { busy } from '../../lib/ai.js';
  import { runSection, sectionRun, stopSection } from '../../lib/sectionWrite.js';
  import { passBusy } from '../../lib/sectionPass.js';
  import { nikudWithHomographs, nakdan } from '../../lib/hebrew/nikud.js';
  import { latinize, phonetic } from '../../lib/hebrew/translit.js';
  import { wordAtCursor } from '../../lib/hebrew/marks.js';
  import Button from '../ui/Button.svelte';
  import Icon from '../ui/Icon.svelte';

  let { sec } = $props();

  let aiOpen = $state(false);
  let toolOpen = $state(false);
  const running = $derived($sectionRun?.secId === sec.id);   // AI is writing this section
  let working = $state('');      // 'nikud' | 'latin' | 'phonetic'

  const OPS = ['write', 'continue', 'rewrite', 'rhyme', 'shorter', 'longer', 'rap', 'backing', 'polish', 'translate'];
  const getTa = () => document.querySelector(`textarea[data-sec="${sec.id}"]`);

  /* ── Hebrew tools ─────────────────────────────────────────────── */
  async function apply(kind, scope) {
    const ta = getTa();
    if (!ta) return;
    let range = null, text;
    if (scope === 'word') {
      range = wordAtCursor(ta);
      if (!range) return toast($t('toastNoWord'), 'error');
      text = range.text;
    } else {
      text = ta.value;
      if (!text.trim()) return toast($t('toastEmpty'), 'error');
    }
    working = kind;
    const songId = $song.id, secId = sec.id, was = ta.value;
    try {
      let out, ambiguous = [];
      if (kind === 'nikud') { const r = await nikudWithHomographs(text, undefined, { whole: $song.sections.map(x => x.text || '').join('\n') }); out = r.text; ambiguous = r.ambiguous; }
      else if (kind === 'latin') { let src = text; try { src = await nakdan(text); } catch {} out = latinize(src); }
      else out = phonetic(text);

      // the text may have been edited, or another song or tab opened, while the server answered
      if ($song.id === songId && ta.isConnected && !ta.readOnly && ta.value === was) {
        if (range) ta.setRangeText(out, range.start, range.end, 'end');
        else ta.setRangeText(out, 0, ta.value.length, 'end');
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        ta.focus();
      } else {
        const text2 = range ? was.slice(0, range.start) + out + was.slice(range.end) : out;
        if ($song.id !== songId || actions.putTexts([{ id: secId, was, text: text2 }]).skipped.length) return toast($t('secChanged'), 'error', 5000);
      }

      if (kind === 'nikud') {
        homographs.update(m => {
          const nm = new Map(m);
          if (ambiguous.length) nm.set(secId, ambiguous);
          else nm.delete(secId);
          return nm;
        });
        toast(ambiguous.length ? $t('toastHomographs', { n: ambiguous.length }) : $t('toastNikudDone'), 'success');
      } else toast($t(kind === 'latin' ? 'toastLatinDone' : 'toastPhoneticDone'), 'success');
    } catch (e) {
      toast($t(kind === 'nikud' ? 'toastNikudFail' : 'toastToolFail'), 'error');
    } finally { working = ''; toolOpen = false; }
  }

  /* ── AI ────────────────────────────────────────────────────────── */
  async function ai(op) {
    aiOpen = false;
    if (running) return stopSection();
    await runSection(sec, op);
  }

  const inView = node => { node.scrollIntoView({ block: 'nearest' }); };
  function clickOutside(node) {
    const h = e => { if (!node.contains(e.target)) { aiOpen = false; toolOpen = false; } };
    document.addEventListener('pointerdown', h, true);
    return { destroy: () => document.removeEventListener('pointerdown', h, true) };
  }
  const kbdOn = $derived($kbdFor === sec.id);
</script>

<div class="tools" role="toolbar" tabindex="-1" use:clickOutside onmousedown={e => { if (!e.target.closest('.menu')) e.preventDefault(); }}>
  <div class="wrap">
    <Button size="sm" variant={running ? 'danger' : 'primary'} icon={running ? 'x' : 'sparkles'}
            onclick={() => running ? ai() : (aiOpen = !aiOpen, toolOpen = false)} disabled={($busy || !!$sectionRun || !!$passBusy) && !running}>
      {running ? $t('aiStop') : 'AI'}
    </Button>
    {#if aiOpen}
      <div class="menu two" use:inView>{#each OPS as op}<button onclick={() => ai(op)}>{$t('aiOp_' + op)}</button>{/each}</div>
    {/if}
  </div>
  <span class="sep"></span>

  <Button size="sm" variant="ghost" title={$t('nikudWordTitle')} disabled={!!working || running} onclick={() => apply('nikud', 'word')}>
    <span class="mono">{working === 'nikud' ? '…' : 'נ׳'}</span> {$t('toolNikud')}
  </Button>
  <Button size="sm" variant="ghost" title={$t('latinWordTitle')} disabled={!!working || running} onclick={() => apply('latin', 'word')}>
    <span class="mono">{working === 'latin' ? '…' : 'Aa'}</span> {$t('toolLatin')}
  </Button>
  <Button size="sm" variant="ghost" title={$t('phoneticWordTitle')} disabled={!!working || running} onclick={() => apply('phonetic', 'word')}>
    <span class="mono">/ˈ/</span> {$t('toolPhonetic')}
  </Button>

  <div class="wrap">
    <Button size="sm" variant="ghost" icon="chevronDown" title={$t('menuSection')} disabled={!!working || running} onclick={() => (toolOpen = !toolOpen, aiOpen = false)} />
    {#if toolOpen && !running}
      <div class="menu end" use:inView>
        <div class="mh">{$t('menuSection')}</div>
        <button onclick={() => apply('nikud', 'all')}>נ׳ {$t('toolNikud')}</button>
        <button onclick={() => apply('latin', 'all')}>Aa {$t('toolLatin')}</button>
        <button onclick={() => apply('phonetic', 'all')}>/ˈ/ {$t('toolPhonetic')}</button>
      </div>
    {/if}
  </div>

  <Button size="sm" variant="ghost" icon="keyboard" active={kbdOn} title={$t('toolKeyboard')}
          onclick={() => kbdFor.set(kbdOn ? null : sec.id)}>{$t('toolKeyboard')}</Button>
</div>

<style>
  .tools { display: flex; align-items: center; gap: 2px; flex-wrap: wrap; margin-top: 6px; padding-top: 8px; border-top: 1px dashed var(--line2); }
  .sep { width: 1px; height: 18px; background: var(--line2); margin: 0 4px; }
  .wrap { position: relative; }
  .menu {
    position: absolute; top: calc(100% + 4px); inset-inline-start: 0; z-index: 60; min-width: 170px;
    background: var(--bg2); border: 1px solid var(--line2); border-radius: var(--r2); box-shadow: var(--shadow);
    padding: 4px; display: flex; flex-direction: column; gap: 2px;
  }
  .menu.end { inset-inline: auto 0; }
  .menu.two { display: grid; grid-template-columns: 1fr 1fr; min-width: 200px; }
  .menu button { padding: 8px 10px; border-radius: var(--r1); font-size: var(--fs-xs); font-weight: 600; color: var(--tx0); text-align: start; }
  .menu button:hover { background: var(--bg3); color: var(--accent); }
  .mh { font-size: var(--fs-3xs); font-weight: 700; color: var(--tx2); padding: 4px 10px 2px; letter-spacing: .05em; }
</style>
