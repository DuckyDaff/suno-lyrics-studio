<script>
  import { onMount } from 'svelte';
  import { user, verify } from './lib/auth.js';
  import { settings } from './lib/settings.js';
  import { lang, dir, design, t } from './lib/i18n.js';
  import { restoredFromSave } from './lib/song.js';
  import { toast } from './lib/toast.js';
  import { startSync } from './lib/sync.js';
  import { startVersions } from './lib/sunoLink.js';
  import { readDeskLink } from './lib/desk.js';
  import { goStage } from './lib/stage.js';
  import { startGoogle } from './lib/google.js';
  import './lib/session.js';       // the Create form and the artist follow the open song
  import Shell from './components/layout/Shell.svelte';
  import StageShell from './components/stage/StageShell.svelte';
  import Login from './components/views/Login.svelte';
  import Toast from './components/ui/Toast.svelte';

  onMount(() => {
    verify();
    startSync();
    startVersions();
    startGoogle();
    const desk = () => readDeskLink() && goStage('master');
    desk(); addEventListener('hashchange', desk);
    if ($user && restoredFromSave) setTimeout(() => toast($t('toastRestored')), 500);
  });

  $effect(() => {
    let theme = $settings.theme;
    if (theme === 'system') theme = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.design = $design;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', $design === 'new' ? (theme === 'light' ? '#e3e9e7' : '#242d32') : '#0b0c10');
    document.documentElement.lang = $lang;
    document.documentElement.dir = $dir;
  });
</script>

{#if $user}
  {#if $design === 'new'}<StageShell />{:else}<Shell />{/if}
{:else}
  <Login />
{/if}
<Toast />
