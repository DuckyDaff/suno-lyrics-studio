<script>
  /** The Google account that signs in to this one. */
  import { onMount } from 'svelte';
  import { googleState, toGoogle, dropGoogle } from '../../lib/google.js';
  import { errMsg } from '../../lib/aiError.js';
  import { t } from '../../lib/i18n.js';
  import { toast } from '../../lib/toast.js';
  import Button from '../ui/Button.svelte';
  import GoogleButton from '../ui/GoogleButton.svelte';

  let now = $state(null), busy = $state(false), bad = $state('');
  onMount(() => { googleState().then(s => { now = s; }).catch(() => {}); });
  async function act(job) {
    busy = true; bad = '';
    try { return await job(); } catch (e) { bad = errMsg(e.code); return null; } finally { busy = false; }
  }
  async function off() {
    const s = confirm($t('ggOffAsk')) && await act(dropGoogle);
    if (s) { now = s; toast($t('ggOff')); }
  }
</script>

{#if now?.on}
  <div class="gs">
    {#if now.email}
      <p>{$t('ggOn')} <b dir="ltr">{now.email}</b></p>
      <div><Button size="sm" onclick={off} disabled={busy}>{$t('ggDrop')}</Button></div>
    {:else}
      <p>{$t('ggWhy')}</p>
      <div><GoogleButton label={$t('ggConnect')} onclick={() => act(toGoogle)} disabled={busy} /></div>
    {/if}
    {#if bad}<p class="bad" role="alert">{bad}</p>{/if}
  </div>
{/if}

<style>
  .gs { display: flex; flex-direction: column; gap: 10px; font-size: var(--fs-sm); line-height: 1.6; }
  .bad { color: var(--err); font-weight: 600; }
</style>
