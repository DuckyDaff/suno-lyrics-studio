<script>
  /** The top bar: the song's name, whose it is and who sings, undo, settings. */
  import { song, actions, canUndo, canRedo, undo, redo } from '../../lib/song.js';
  import { activeArtist } from '../../lib/artists.js';
  import { isPhone, view } from '../../lib/ui.js';
  import { sheet, goStage } from '../../lib/stage.js';
  import { lock, VOICE_OPTS, pickVoice } from '../../lib/songTools.js';
  import { t } from '../../lib/i18n.js';
  import { toast } from '../../lib/toast.js';
  import Icon from '../ui/Icon.svelte';

  const artist = $derived($activeArtist?.name || '');
  const voice = $derived(VOICE_OPTS.find(([v]) => v === $song.voice)?.[1]);
  function doUndo() { undo(); toast($t('toastUndo')); }
  function doRedo() { redo(); toast($t('toastRedo')); }
  /* the arrows open the list; without it every step on the way would already be chosen */
  function arrows(e) { if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.currentTarget.showPicker) { e.preventDefault(); e.currentTarget.showPicker(); } }
  const settings = () => ($view === 'settings' ? view.set('editor') : view.set('settings'));
</script>

<header class="head">
  {#if $isPhone}
    <button class="name" onclick={() => sheet.set('song')} title={$t('shSong')}>
      <b class:none={!$song.title.trim()} dir="auto">{$song.title.trim() || $t('untitled')}</b>
      <small class:unset={!voice}>{#if artist}<bdi>{artist}</bdi>{', '}{/if}{voice ? $t(voice) : $t('vpLabel') + '?'}</small>
    </button>
  {:else}
    <input class="title" dir={$song.title ? 'auto' : undefined} placeholder={$t('untitled')} aria-label={$t('shTitle')} value={$song.title} oninput={e => actions.setTitle(e.target.value)} />
    <button class="chip" onclick={() => sheet.set('song')} title={$t('shIdeas')}>{$t('shNames')}</button>
    <button class="chip" class:unset={!artist} onclick={() => sheet.set('song')} title={$t('arTitle')}><bdi>{artist || $t('arTitle')}</bdi></button>
    <select class="chip" class:unset={!voice} class:warn={!voice} value={$song.voice || ''} disabled={$lock} onchange={e => pickVoice(e.target.value)} onkeydown={arrows} title={$t('vpTitle')} aria-label={$t('vpLabel')}>
      <option value="">{$t('vpLabel')}?</option>
      {#each VOICE_OPTS as [v, k]}<option value={v}>{$t(k)}</option>{/each}
    </select>
    <span class="gap"></span>
  {/if}
  <button class="ic" onclick={doUndo} disabled={!$canUndo} title={$t('undo')} aria-label={$t('undo')}><Icon name="undo" size={18} /></button>
  <button class="ic" onclick={doRedo} disabled={!$canRedo} title={$t('redo')} aria-label={$t('redo')}><Icon name="redo" size={18} /></button>
  <button class="chip set" class:on={$view === 'settings'} aria-pressed={$view === 'settings'} onclick={settings}>{$t('navSettings')}</button>
</header>

<style>
  .head { display: flex; align-items: center; gap: 10px; padding: 0 18px; background: var(--bg1); min-width: 0; }
  .title {
    flex: 0 1 auto; field-sizing: content; min-width: 120px; max-width: min(46vw, 620px); height: 44px; padding: 0 8px; margin-inline-start: -8px;
    font: 700 27px/1.2 var(--font-song); color: var(--tx0); background: none; border: 1px solid transparent; border-radius: var(--r2); text-overflow: ellipsis;
  }
  .title:hover { background: var(--bg2); }
  .title:focus { background: var(--bg0); border-color: var(--bg3); outline: none; }
  .chip { height: 36px; padding: 0 12px; border: 0; border-radius: var(--r2); background: var(--bg2); color: var(--tx1); font-size: 15px; font-weight: 600; white-space: nowrap; flex-shrink: 0; cursor: pointer; }
  .chip:hover:not(:disabled) { background: var(--bg3); color: var(--tx0); }
  .chip option { background: var(--bg1); color: var(--tx0); }
  .chip.unset { color: var(--tx2); }
  .chip.warn { color: var(--warn); }
  .chip.on { background: var(--tx0); color: var(--bg0); }
  .gap { flex: 1; }
  .ic { width: 36px; height: 36px; border-radius: var(--r2); display: grid; place-items: center; color: var(--tx1); flex-shrink: 0; }
  .ic:hover:not(:disabled) { background: var(--bg2); color: var(--tx0); }
  .ic:disabled { opacity: .35; }
  .name { flex: 1; min-width: 0; height: 100%; text-align: start; display: flex; flex-direction: column; justify-content: center; }
  .name b { font: 700 20px/1.2 var(--font-song); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: start; }
  .name b.none { color: var(--tx2); }
  .name small { font-size: 13px; line-height: 1.3; color: var(--tx2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .name small.unset { color: var(--warn); }
  @media (max-width: 1100px) { .head { gap: 7px; padding: 0 12px; } .title { font-size: 23px; max-width: 34vw; } .chip { padding: 0 10px; } }
  @media (max-width: 768px) { .head { gap: 2px; padding: 0 14px; } .chip { height: 44px; } .ic { width: 42px; height: 44px; } }
</style>
