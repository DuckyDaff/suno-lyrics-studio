<script>
  /** The songs, what Gala sent, and the translation into English. */
  import { onMount } from 'svelte';
  import { view } from '../../lib/ui.js';
  import { settings } from '../../lib/settings.js';
  import { kidNew, countKid } from '../../lib/kidNew.js';
  import { t } from '../../lib/i18n.js';
  import Songs from '../views/Songs.svelte';
  import KidIdeas from '../views/KidIdeas.svelte';
  import Translate from '../views/Translate.svelte';
  onMount(countKid);
</script>

<div class="homeTop"><div class="s-seg">
  <button class:on={$view === 'songs'} aria-pressed={$view === 'songs'} onclick={() => view.set('songs')}>{$t('lsMine')}</button>
  <button class:on={$view === 'kid'} aria-pressed={$view === 'kid'} onclick={() => view.set('kid')}>{$t('lsKid', { n: $settings.kidName || 'גאלה' })}{#if $kidNew}<small title={$t('lsKidNew', { n: $kidNew })}>{$kidNew}</small>{/if}</button>
  <button class:on={$view === 'translate'} aria-pressed={$view === 'translate'} onclick={() => view.set('translate')}>{$t('navTr')}</button>
</div></div>
{#if $view === 'translate'}<Translate />{:else if $view === 'kid'}<KidIdeas />{:else}<Songs />{/if}
