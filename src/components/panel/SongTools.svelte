<script>
  /** What Claude can do to the words of the open song: prepare for Suno, fresh words. */
  import { passBusy } from '../../lib/sectionPass.js';
  import { lyrics, hasText, lock, locked, fix, syn, synLevel, setSynLevel, prepare, unprepare, freshWords, synUndo, synRedo, hideMarks } from '../../lib/songTools.js';
  import SunoFixPanel from './SunoFixPanel.svelte';
  import SynonymPanel from './SynonymPanel.svelte';
  import SayPanel from './SayPanel.svelte';
</script>

{#if $hasText}
  <SunoFixPanel info={$fix && { ...$fix, before: true }} busy={$passBusy === 'fix'} disabled={$locked} lock={$lock} text={$lyrics} onRun={prepare} onRevert={unprepare} />
  <SayPanel />
  <SynonymPanel info={$syn} busy={$passBusy === 'syn'} disabled={$locked} lock={$lock}
                level={$synLevel} onLevel={setSynLevel} onRun={freshWords} onUndo={synUndo} onRedo={synRedo} onHide={hideMarks} />
{/if}
