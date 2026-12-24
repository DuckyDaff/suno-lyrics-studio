<script>
  import { song } from '../../lib/song.js';
  import { settings } from '../../lib/settings.js';
  import { buildLyrics } from '../../lib/suno.js';
  import { takeSnap, applyPass, passBusy, passes, undone, addPass, takeBack, canPutAgain, putAgain } from '../../lib/sectionPass.js';
  import { runSunoFix } from '../../lib/sunoFix.js';
  import { nikudLyrics, HEBREW_RE } from '../../lib/hebrew/nikud.js';
  import { genState as g } from '../../lib/genState.js';
  import { busy } from '../../lib/ai.js';
  import { sectionRun } from '../../lib/sectionWrite.js';
  import { t } from '../../lib/i18n.js';
  import { toast } from '../../lib/toast.js';
  import SectionCard from './SectionCard.svelte';
  import AddSection from './AddSection.svelte';
  import SunoFixPanel from '../panel/SunoFixPanel.svelte';
  import SynonymPanel from '../panel/SynonymPanel.svelte';
  import { runSynonyms, markRanges, synMarks, SYN_LEVELS } from '../../lib/synonyms.js';
  import { get } from 'svelte/store';

  const lyrics = $derived(buildLyrics($song));
  const hasText = $derived($song.sections.some(x => (x.text || '').trim()));
  /* a pass writes section by section: what was edited while it ran, or after it, stays as the user left it */
  const lastOf = kind => $passes.filter(p => p.kind === kind && p.songId === $song.id).pop() || null;
  const fix = $derived(lastOf('fix'));
  const again = $derived(canPutAgain($undone, $song) ? $undone : null);
  const synOn = $derived(lastOf('syn'));
  const syn = $derived(again || synOn);
  const keptToast = names => { if (names.length) toast($t('keptEdited', { s: names.join(', ') }), '', 6000); };
  const otherToast = names => { if (names.length) toast($t('passOther', { s: names.join(', ') }), '', 6000); };
  function backToast({ names, whole }) { if (whole) toast($t('passWhole'), '', 6000); otherToast(names); }
  /* taking a pass back while something is being written would only make that one fail */
  const lock = $derived(!!$passBusy || !!$sectionRun);
  const shortToast = names => { if (names.length) toast($t('passShort', { s: names.join(', ') }), '', 7000); };
  const locked = $derived($busy || !!$passBusy || !!$sectionRun);
  function passError(e, failKey) {
    if (e.code === 'aborted') return;
    if (e.code === 'gone') toast($t('passGone'), '', 5000);
    else toast($t(e.code === 'changed' ? 'passChanged' : failKey), 'error', 5000);
  }

  /** the editor holds the user's own words: change only how they are written */
  async function run() {
    if (locked || !hasText) return;
    const snap = takeSnap(), he = HEBREW_RE.test(snap.lyrics), voice = $song.voice || '', nikud = $settings.autoNikud;
    passBusy.set('fix');
    try {
      const r = await runSunoFix(snap.lyrics, { keepWords: true, style: $song.style, form: $g.form, language: he ? 'Hebrew' : '' });
      let text = r.lyrics;
      if (nikud && HEBREW_RE.test(text)) { try { text = await nikudLyrics(text, null, voice); } catch {} }
      const { rec, kept, short } = applyPass(snap, text);
      addPass({ kind: 'fix', songId: snap.songId, rec, changes: r.changes, at: Date.now() });
      toast($t('fxDone'), 'success');
      keptToast(kept); shortToast(short);
    } catch (e) { passError(e, 'fxFail'); }
    finally { passBusy.set(''); }
  }
  function revert() {
    if (!fix) return;
    backToast(takeBack('fix')); synMarks.set({});
  }

  /* fresh words: Claude swaps words for synonyms; the new words are highlighted until the section is edited */
  const marked = $derived(Object.keys($synMarks).length > 0);
  /* how far the pass goes (words / + spelling / + phrasing), remembered on this device */
  let synLevel = $state((() => { try { const v = localStorage.getItem('melodraft_syn_level'); return SYN_LEVELS.includes(v) ? v : 'words'; } catch { return 'words'; } })());
  function setSynLevel(v) { synLevel = v; try { localStorage.setItem('melodraft_syn_level', v); } catch {} }
  /** highlight every word the pass changed, in the sections that still hold its text */
  function mark(rec) {
    const pairs = rec.items ? rec.items.map(it => [it.id, it.was, it.text]) : rec.after.map((x, i) => [x.id, rec.before[i]?.text || '', x.text || '']);
    const out = {};
    for (const [id, was, text] of pairs) {
      if ((get(song).sections.find(x => x.id === id)?.text || '') !== text) continue;
      const ranges = markRanges(was, text);
      if (ranges.length) out[id] = { text, ranges };
    }
    synMarks.set(out);
  }
  async function runSyn() {
    if (locked || !hasText) return;
    const snap = takeSnap(), he = HEBREW_RE.test(snap.lyrics), voice = $song.voice || '';
    passBusy.set('syn');
    try {
      const r = await runSynonyms(snap.lyrics, { language: he ? 'Hebrew' : '', level: synLevel, vocalize: $settings.autoNikud && he ? x => nikudLyrics(x, null, voice) : null });
      const { rec, kept, short } = applyPass(snap, r.lyrics);
      mark(rec);
      addPass({ kind: 'syn', songId: snap.songId, rec, changes: r.changes, at: Date.now() });
      const made = r.changes.filter(c => !c.kept).length;
      toast(made ? $t('synDone', { n: made }) : $t('synNone'), 'success');
      keptToast(kept); shortToast(short);
    } catch (e) { passError(e, 'synFail'); }
    finally { passBusy.set(''); }
  }
  function synUndo() {
    if (!synOn) return;
    backToast(takeBack('syn')); synMarks.set({});
  }
  function synRedo() {
    if (!again) return;
    const { names, pass } = putAgain();
    otherToast(names); mark(pass.rec);
  }
</script>

<div class="editor">
  {#if hasText}
    <SunoFixPanel info={fix && { ...fix, before: true }} busy={$passBusy === 'fix'} disabled={locked} {lock} text={lyrics} onRun={run} onRevert={revert} />
    <SynonymPanel info={syn ? { ...syn, on: !again, marked } : null} busy={$passBusy === 'syn'} disabled={locked} {lock}
                  level={synLevel} onLevel={setSynLevel} onRun={runSyn} onUndo={synUndo} onRedo={synRedo} onHide={() => synMarks.set({})} />
  {/if}
  {#each $song.sections as sec, i (sec.id)}
    <SectionCard {sec} index={i} total={$song.sections.length} />
  {/each}
  <AddSection />
</div>

<style>
  .editor {
    max-width: 860px; margin: 0 auto; padding: 18px 20px 40px;
    display: flex; flex-direction: column; gap: 12px;
  }
  @media (max-width: 768px) { .editor { padding: 12px 12px 32px; gap: 10px; } }
</style>
