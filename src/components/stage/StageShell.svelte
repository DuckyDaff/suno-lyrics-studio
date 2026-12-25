<script>
  /**
   * The design with the stages. The song is always on screen, with the stage the user is in next to it (and one
   * more on a wide screen). On a phone: one of them at a time, and the stages in the bottom bar.
   */
  import { view, isPhone, isWide, isFold, previewOpen, modal } from '../../lib/ui.js';
  import { stage, sub, tools, sheet, pane, fresh, waiting } from '../../lib/stage.js';
  import { lyricRun } from '../../lib/create.js';
  import { coverStep } from '../../lib/coverState.js';
  import { coverHere } from '../../lib/coverRun.js';
  import { dialog, outside } from '../../lib/dialog.js';
  import { t } from '../../lib/i18n.js';
  import Head from './Head.svelte';
  import Path from './Path.svelte';
  import SongPane from './SongPane.svelte';
  import StagePane from './StagePane.svelte';
  import ActionBar from './ActionBar.svelte';
  import Home from './Home.svelte';
  import SongSheet from './SongSheet.svelte';
  import Sheet from '../ui/Sheet.svelte';
  import Settings from '../views/Settings.svelte';
  import WriteOptions from '../panel/WriteOptions.svelte';
  import ExportView from '../layout/ExportView.svelte';
  import TemplatesModal from '../modals/TemplatesModal.svelte';
  import ImportModal from '../modals/ImportModal.svelte';
  import PendingModal from '../modals/PendingModal.svelte';

  /* wide screen: the neighbour of the stage */
  const beside = $derived($stage === 'sound' ? 'idea' : 'sound');
  /* phone, words stage: the song itself, unless its tools were asked for */
  const phoneSong = $derived($isPhone && $view === 'editor' && $stage === 'words' && !$tools && !$sub);
  /* the new words bring their own buttons, so the stage's button waits until they are used */
  const resultBar = $derived($pane === 'new' && !!$fresh && !($fresh === 'cover' ? $coverStep : $lyricRun));
  const close = () => { previewOpen.set(false); modal.set(''); };
</script>

<div class="app" class:phone={$isPhone} class:fold={$isFold} class:wide={$isWide}>
  <Head />
  {#if !$isPhone}<Path />{/if}

  <main class="main">
    {#if $isPhone}
      {#if phoneSong}
        <div class="col"><SongPane />{#if !resultBar}<ActionBar stage="words" />{/if}</div>
      {:else if $view === 'editor'}<StagePane which={$stage} bar />
      {:else}<div class="page">{#if $view === 'settings'}<Settings />{:else}<Home />{/if}</div>{/if}
    {:else}
      <SongPane />
      {#if $view === 'editor'}
        <StagePane which={$stage} bar />
        {#if $isWide}<StagePane which={beside} />{/if}
      {:else}<div class="page rest">{#if $view === 'settings'}<Settings />{:else}<Home />{/if}</div>{/if}
    {/if}
  </main>

  {#if $isPhone}<Path />{/if}
</div>

{#if $sheet === 'song'}<Sheet title={$t('shSong')} onclose={() => sheet.set('')}><SongSheet /></Sheet>
{:else if $sheet === 'write'}<Sheet title={$t('wrTitle')} onclose={() => sheet.set('')}><WriteOptions structure={false} /></Sheet>{/if}

{#if $previewOpen || $modal}
  <div class="overlay" role="presentation" use:outside={close}>
    <div class="over" role="dialog" aria-modal="true" aria-label={$t($modal === 'templates' ? 'templatesTitle' : $modal === 'import' ? 'importTitle' : 'exportTitle')} tabindex="-1" use:dialog={{ close }}>{#if $modal === 'templates'}<TemplatesModal />{:else if $modal === 'import'}<ImportModal />{:else}<ExportView modal />{/if}</div>
  </div>
{/if}
<PendingModal />
<div class="sr-only" style="top: 0" role="status">{$lyricRun || $coverHere ? $t('stWriting') : $waiting ? $t('stFresh') : ''}</div>

<style>
  .app {
    height: 100dvh; display: grid; grid-template-rows: 58px 66px minmax(0, 1fr); background: var(--bg0);
    padding-top: env(safe-area-inset-top, 0px); padding-left: env(safe-area-inset-left, 0px); padding-right: env(safe-area-inset-right, 0px);
  }
  .main { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); min-width: 0; min-height: 0; }
  .wide .main { grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr) minmax(0, .8fr); }
  .fold { grid-template-rows: 50px 56px minmax(0, 1fr); }
  .fold .main { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .phone { grid-template-rows: 54px minmax(0, 1fr) auto; }
  .phone > :global(.nav) { min-height: 62px; }
  .phone .main { grid-template-columns: minmax(0, 1fr); }
  .col { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
  .col > :global(.song) { flex: 1; }
  .page { overflow-y: auto; min-width: 0; min-height: 0; background: var(--bg1); }
  .rest { border-inline-start: 1px solid var(--line); }
  .wide .rest { grid-column: 2 / -1; }
  .overlay { position: fixed; inset: 0; z-index: 300; background: rgba(10,14,16,.6); display: flex; align-items: center; justify-content: center; padding: 24px; }
  .over { outline: none; width: min(760px, 100%); max-height: 90dvh; overflow: auto; border-radius: 8px; background: var(--bg1); box-shadow: var(--shadow); }
  .phone ~ .overlay { padding: 10px; }
</style>
