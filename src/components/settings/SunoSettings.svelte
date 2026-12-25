<script>
  /** Which Suno version the song is for, and the connection to Suno that keeps the list up to date. */
  import { onMount } from 'svelte';
  import { user } from '../../lib/auth.js';
  import { settings, setSetting } from '../../lib/settings.js';
  import { limits, versionsFor } from '../../lib/suno.js';
  import { checkVersions, connect, disconnect } from '../../lib/sunoLink.js';
  import { errMsg } from '../../lib/aiError.js';
  import { lang, t } from '../../lib/i18n.js';
  import { toast } from '../../lib/toast.js';
  import Button from '../ui/Button.svelte';

  const admin = $derived($user?.role === 'admin');
  const list = $derived($versionsFor($settings.sunoVersion));
  let now = $state(null);       // what the server knows about the connection
  let busy = $state(false);
  let bad = $state('');
  const when = $derived(now?.at ? new Date(now.at).toLocaleString($lang === 'he' ? 'he-IL' : 'en-GB', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
  const about = $derived(now?.connected ? [now.plan, now.credits != null && $t('svCredits', { n: now.credits.toLocaleString('en-US') }), when && $t('svChecked', { t: when })].filter(Boolean).join(' · ') : '');

  async function act(job) {
    busy = true; bad = '';
    try { return await job(); }
    catch (e) { bad = errMsg(e.code); return null; }
    finally { busy = false; }
  }
  const look = again => act(async () => { now = await checkVersions(again); return now; });
  onMount(() => { if (admin) look(false); });
  async function again() { const j = await look(true); if (j && !j.state) toast($t('svUpToDate', { v: limits('auto').label }), 'success', 4000); }
  async function off() {
    const j = confirm($t('svOffAsk')) && await act(disconnect);
    if (!j) return;
    now = { ...now, connected: false, state: '' };
    toast($t(j.cancelled === false ? 'svOffBut' : 'svOff'), '', j.cancelled === false ? 9000 : undefined);
  }
</script>

<section class="card" id="suno-versions">
  <h3>{$t('sunoVersion')}</h3>
  <p class="faint">{$t('sunoVersionHint')}</p>
  <div class="seg">
    {#each list as v (v.id)}
      <button class:all={v.id === 'auto'} class:active={$settings.sunoVersion === v.id} aria-pressed={$settings.sunoVersion === v.id} onclick={() => setSetting('sunoVersion', v.id)}>
        {v.id === 'auto' ? $t('svAuto', { v: v.label }) : v.label}<small>{v.style} / {v.lyrics}</small>
      </button>
    {/each}
  </div>
  {#if admin}
    <div class="link">
      {#if now?.connected}
        <p class="st" class:ok={!now.state} class:no={now.state} role="status">{now.state ? errMsg(now.state) : $t('svOn')}{#if about}<small>{about}</small>{/if}</p>
        <div class="row">
          {#if now.state === 'suno_again'}<Button variant="primary" onclick={() => act(connect)} disabled={busy}>{$t('svConnect')}</Button>{/if}
          <Button size="sm" onclick={again} disabled={busy}>{$t(busy ? 'svChecking' : 'svCheck')}</Button>
          <Button size="sm" onclick={off} disabled={busy}>{$t('svDisconnect')}</Button>
        </div>
      {:else if now || bad}
        <p>{$t('svWhy')}</p>
        <div><Button variant="primary" onclick={() => act(connect)} disabled={busy}>{$t(busy ? 'svOpening' : 'svConnect')}</Button></div>
        <p class="faint small">{$t('svNote')}</p>
      {:else}<p class="faint" role="status">{$t('svChecking')}</p>{/if}
      {#if bad}<p class="st no" role="alert">{bad}</p>{/if}
    </div>
  {/if}
</section>

<style>
  .card { padding: 18px; display: flex; flex-direction: column; gap: 10px; }
  h3 { font-size: var(--fs-sm); font-weight: 700; color: var(--tx1); }
  .seg { display: flex; gap: 6px; flex-wrap: wrap; }
  .seg button {
    flex: 1 1 104px; padding: 10px 8px; white-space: nowrap; border-radius: var(--r2); background: var(--bg2);
    border: 1px solid var(--line); color: var(--tx1); font-weight: 600; display: flex; flex-direction: column; align-items: center; gap: 2px;
  }
  .seg button.all { flex-basis: 100%; }
  .seg button small { font-family: var(--font-mono); font-size: var(--fs-3xs); color: var(--tx2); }
  .seg button.active { background: var(--accent-bg); border-color: var(--accent-bd); color: var(--accent); }
  .link { display: flex; flex-direction: column; gap: 10px; margin-top: 6px; font-size: var(--fs-sm); line-height: 1.6; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
  .st { font-weight: 600; }
  .st small { display: block; font-size: inherit; font-weight: 400; color: var(--tx2); }
  .st.ok { color: var(--ok); }
  .st.no { color: var(--err); }
  .small { font-size: var(--fs-xs); line-height: 1.5; }
</style>
