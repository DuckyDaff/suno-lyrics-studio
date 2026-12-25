<script>
  /** The library and the Studio, next to the song they go into. */
  import { sub } from '../../lib/stage.js';
  import { t } from '../../lib/i18n.js';
  import LibraryTab from '../panel/LibraryTab.svelte';
  import StudioTab from '../panel/StudioTab.svelte';
  let tab = $state('library');
</script>

<div class="hd">
  <h2>{$t('sdTagsTitle')}</h2>
  <button class="s-ctl" onclick={() => sub.set('')}>{$t('sdBack')}</button>
</div>
<div class="s-seg">
  <button class:on={tab === 'library'} aria-pressed={tab === 'library'} onclick={() => (tab = 'library')}>{$t('tabLibrary')}</button>
  <button class:on={tab === 'studio'} aria-pressed={tab === 'studio'} onclick={() => (tab = 'studio')}>{$t('navStudio')}</button>
</div>
<div class="tagsBody">{#if tab === 'library'}<LibraryTab />{:else}<StudioTab />{/if}</div>
