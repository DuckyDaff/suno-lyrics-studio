<script>
  import { view, panelTab, mobileTab, isPhone, isFold, previewOpen, editorFocus, modal } from '../../lib/ui.js';
  import { song } from '../../lib/song.js';
  import { t } from '../../lib/i18n.js';
  import TemplatesModal from '../modals/TemplatesModal.svelte';
  import ImportModal from '../modals/ImportModal.svelte';
  import PendingModal from '../modals/PendingModal.svelte';
  import { settings } from '../../lib/settings.js';
  import Rail from './Rail.svelte';
  import TopBar from './TopBar.svelte';
  import MobileTabs from './MobileTabs.svelte';
  import ExportBar from './ExportBar.svelte';
  import ExportView from './ExportView.svelte';
  import Workspace from './Workspace.svelte';
  import EditorPanel from './EditorPanel.svelte';
  import LeftPanel from './LeftPanel.svelte';
  import Editor from '../editor/Editor.svelte';
  import SidePanel from '../panel/SidePanel.svelte';
  import Songs from '../views/Songs.svelte';
  import Settings from '../views/Settings.svelte';
  import KidIdeas from '../views/KidIdeas.svelte';
  import Translate from '../views/Translate.svelte';

  // phone: which surface fills the screen
  const phoneSurface = $derived(
    $view !== 'editor' ? 'view' :
    $mobileTab === 'editor' ? 'editor' :
    $mobileTab === 'export' ? 'export' : 'panel'
  );
  $effect(() => {
    if ($isPhone && ['ai', 'style', 'library', 'cover'].includes($mobileTab)) panelTab.set($mobileTab);
  });
  const words = $derived($song.sections.reduce((n, x) => n + (x.text || '').split(/\s+/).filter(Boolean).length, 0));
</script>

<div class="shell" class:phone={$isPhone} class:fold={$isFold} class:focus={$editorFocus && !$settings.editorCollapsed} class:collapsed={$settings.editorCollapsed} class:lc={$settings.leftCollapsed} style="--editor-w:{$settings.editorW}px">
  {#if !$isPhone && !$isFold}<div class="rail"><Rail /></div>{/if}
  <div class="top"><TopBar /></div>

  {#if $isPhone}
    <main class="main">
      {#if phoneSurface === 'editor'}<Editor />
      {:else if phoneSurface === 'panel'}<SidePanel />
      {:else if phoneSurface === 'export'}<ExportView />
      {:else if $view === 'songs'}<Songs />
      {:else if $view === 'kid'}<KidIdeas />
      {:else if $view === 'translate'}<Translate />
      {:else if $view === 'settings'}<Settings />{/if}
    </main>
    <div class="tabs"><MobileTabs /></div>
  {:else if $isFold && $view === 'editor'}
    <!-- unfolded foldable: two equal panes meeting at the hinge — the song on one side, the tools on the other -->
    <section class="pane paneE">
      <div class="ph"><span class="pt">📝 {$t('editorTitle')}</span><span class="pm mono">{$song.sections.length} · {words}w</span></div>
      <div class="pb"><Editor /></div>
    </section>
    <section class="pane paneW"><SidePanel /></section>
    <div class="export"><ExportBar /></div>
  {:else if $view === 'editor'}
    <aside class="editor"><EditorPanel /></aside>
    <main class="center"><Workspace /></main>
    <aside class="left"><LeftPanel /></aside>
    <div class="export"><ExportBar /></div>
  {:else}
    <main class="full">
      {#if $view === 'songs'}<Songs />{:else if $view === 'kid'}<KidIdeas />{:else if $view === 'translate'}<Translate />{:else if $view === 'settings'}<Settings />{/if}
    </main>
  {/if}
</div>

{#if $previewOpen && !$isPhone}
  <div class="overlay" role="presentation" onclick={e => { if (e.target === e.currentTarget) previewOpen.set(false); }}
       onkeydown={e => { if (e.key === 'Escape') previewOpen.set(false); }}>
    <div class="sheet"><ExportView modal /></div>
  </div>
{/if}

<PendingModal />

{#if $modal}
  <div class="overlay" role="presentation" onclick={e => { if (e.target === e.currentTarget) modal.set(''); }}
       onkeydown={e => { if (e.key === 'Escape') modal.set(''); }}>
    <div class="sheet">
      {#if $modal === 'templates'}<TemplatesModal />{:else if $modal === 'import'}<ImportModal />{/if}
    </div>
  </div>
{/if}

<style>
  /* RTL: columns run right → left: rail · editor · centre workspace · library/studio */
  .shell {
    display: grid;
    grid-template-columns: var(--rail-w) var(--editor-w) minmax(0, 1fr) var(--panel-w);
    grid-template-rows: var(--top-h) minmax(0, 1fr) var(--export-h);
    height: 100dvh; background: var(--bg0);
    padding-top: env(safe-area-inset-top, 0px);
    padding-left: env(safe-area-inset-left, 0px);
    padding-right: env(safe-area-inset-right, 0px);
    --panel-w: 340px;
  }
  .shell.focus { grid-template-columns: var(--rail-w) minmax(0, 1fr) 460px var(--panel-w); }
  .shell.collapsed { grid-template-columns: var(--rail-w) 40px minmax(0, 1fr) var(--panel-w); }
  /* library / studio folded into a strip: the workspace gets the room */
  .shell.lc { --panel-w: 44px !important; }

  .rail   { grid-column: 1; grid-row: 1 / -1; border-inline-end: 1px solid var(--line); background: var(--bg1); }
  .top    { grid-column: 2 / -1; grid-row: 1; border-bottom: 1px solid var(--line); background: var(--bg1); position: relative; }
  .top::before { content: ''; position: absolute; left: 0; right: 0; bottom: 100%; height: env(safe-area-inset-top, 0px); background: var(--bg1); }
  .editor { grid-column: 2; grid-row: 2; min-height: 0; min-width: 0; background: var(--bg0); border-inline-end: 1px solid var(--line); }
  .center { grid-column: 3; grid-row: 2; min-height: 0; min-width: 0; background: var(--bg0); }
  .left   { grid-column: 4; grid-row: 2; min-height: 0; min-width: 0; border-inline-start: 1px solid var(--line); background: var(--bg1); }
  .export { grid-column: 2 / -1; grid-row: 3; border-top: 1px solid var(--line); background: var(--bg1); }
  .full   { grid-column: 2 / -1; grid-row: 2 / -1; overflow: auto; min-height: 0; }

  @media (max-width: 1400px) { .shell { --panel-w: 300px; } }
  @media (max-width: 1180px) { .shell { --panel-w: 270px; } .shell:not(.focus):not(.phone):not(.collapsed) { grid-template-columns: var(--rail-w) min(var(--editor-w), 360px) minmax(0, 1fr) var(--panel-w); } }

  /* unfolded foldable: no rail, two symmetric panes (the split lands on the hinge) */
  .shell.fold { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important; grid-template-rows: 50px minmax(0, 1fr) var(--export-h); }
  .shell.fold .top, .shell.fold .export, .shell.fold .full { grid-column: 1 / -1; }
  .shell.fold .paneE { grid-column: 1; grid-row: 2; }
  .shell.fold .paneW { grid-column: 2; grid-row: 2; border-inline-start: 1px solid var(--line); }
  .pane { min-width: 0; min-height: 0; display: flex; flex-direction: column; background: var(--bg0); }
  .ph { height: 42px; flex-shrink: 0; display: flex; align-items: center; gap: 8px; padding: 0 14px; border-bottom: 1px solid var(--line); background: var(--bg1); }
  .pt { flex: 1; font-size: var(--fs-sm); font-weight: 800; color: var(--tx0); }
  .pm { font-size: var(--fs-3xs); color: var(--tx2); }
  .pb { flex: 1; min-height: 0; overflow-y: auto; }
  .shell.fold .paneW :global(.tabs) { height: 42px; padding-top: 0; align-items: flex-end; background: var(--bg1); }

  .shell.phone {
    grid-template-columns: minmax(0, 1fr) !important;
    grid-template-rows: 52px minmax(0, 1fr) var(--tabs-h);
    padding-bottom: env(safe-area-inset-bottom);
  }
  .shell.phone .top  { grid-column: 1; }
  .shell.phone .main { grid-column: 1; grid-row: 2; overflow: auto; min-height: 0; min-width: 0; }
  .shell.phone .tabs { grid-column: 1; grid-row: 3; border-top: 1px solid var(--line); background: var(--bg1); }

  .overlay {
    position: fixed; inset: 0; background: rgba(0,0,0,.55); backdrop-filter: blur(3px);
    display: flex; align-items: center; justify-content: center; z-index: 300; padding: 24px;
  }
  .sheet { width: min(760px, 100%); max-height: 90vh; overflow: auto; border-radius: var(--r4); background: var(--bg1); border: 1px solid var(--line2); box-shadow: var(--shadow); }
</style>
