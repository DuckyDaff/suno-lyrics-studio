<script>
  import { onMount } from 'svelte';
  import { login, register } from '../../lib/auth.js';
  import { googleState, toGoogle, googleBad } from '../../lib/google.js';
  import { askIn, waiting, forget } from '../../lib/pair.js';
  import { errMsg } from '../../lib/aiError.js';
  import { t } from '../../lib/i18n.js';
  import Button from '../ui/Button.svelte';
  import GoogleButton from '../ui/GoogleButton.svelte';

  let mode = $state('login');
  let username = $state('');
  let password = $state('');
  let email = $state('');
  let error = $state('');
  let busy = $state(false);
  let google = $state(false);
  onMount(() => { googleState().then(s => { google = s.on; }).catch(() => {}); });

  let code = $state(''), stop = null;
  function pair() {
    error = ''; $googleBad = ''; mode = 'pair'; code = ''; stop?.();
    stop = askIn(c => { code = c; }, bad => { code = ''; error = errMsg(bad); });
  }
  function noPair() { stop?.(); stop = null; forget(); error = ''; mode = 'login'; }
  onMount(() => { if (waiting()) pair(); return () => stop?.(); });

  async function submit(e) {
    e.preventDefault();
    error = ''; $googleBad = ''; busy = true;
    try {
      mode === 'login' ? await login(username.trim(), password) : await register(username.trim(), password, email.trim());
    } catch (err) { error = err.message || $t('loginError'); }
    busy = false;
  }
  async function viaGoogle() {
    error = ''; $googleBad = ''; busy = true;
    try { await toGoogle(); } catch (err) { $googleBad = err.code; }
    busy = false;
  }
</script>

<div class="wrap">
  <form class="card" onsubmit={submit}>
    <img src="/icon-192.png" alt="" width="64" height="64" />
    <h1>MeloDraft</h1>
    <h2>{$t(mode === 'pair' ? 'prTitle' : mode === 'login' ? 'loginTitle' : 'registerTitle')}</h2>
    {#if mode === 'pair'}
      {#if code}
        <output class="code" dir="ltr">{code.slice(0, 4)} {code.slice(4)}</output>
        <p class="how">{$t('prHow')}</p>
      {:else if error}
        <p class="err" role="alert">{error}</p>
        <Button variant="primary" size="lg" onclick={pair}>{$t('prNew')}</Button>
      {/if}
      <button type="button" class="switch" onclick={noPair}><b>{$t('prBack')}</b></button>
    {:else}

    <input class="field" placeholder={$t('username')} bind:value={username} autocomplete="username" required />
    {#if mode === 'register'}
      <input class="field" type="email" placeholder={$t('email')} bind:value={email} autocomplete="email" required />
    {/if}
    <input class="field" type="password" placeholder={$t('password')} bind:value={password}
           autocomplete={mode === 'login' ? 'current-password' : 'new-password'} required />

    {#if error || $googleBad}<p class="err" role="alert">{error || errMsg($googleBad)}</p>{/if}

    <Button type="submit" variant="primary" size="lg" disabled={busy}>{$t(mode === 'login' ? 'loginBtn' : 'registerBtn')}</Button>
    {#if google && mode === 'login'}<GoogleButton label={$t('ggLogin')} onclick={viaGoogle} disabled={busy} />{/if}
    {#if mode === 'login'}<Button size="lg" onclick={pair} disabled={busy}>{$t('prLogin')}</Button>{/if}
    <button type="button" class="switch" onclick={() => { mode = mode === 'login' ? 'register' : 'login'; error = ''; $googleBad = ''; }}>
      {$t(mode === 'login' ? 'noAccount' : 'haveAccount')} <b>{$t(mode === 'login' ? 'registerBtn' : 'loginBtn')}</b>
    </button>
    {/if}
  </form>
</div>

<style>
  .wrap { min-height: 100dvh; display: grid; place-items: center; padding: calc(24px + env(safe-area-inset-top, 0px)) 24px calc(24px + env(safe-area-inset-bottom, 0px)); }
  .card {
    width: min(380px, 100%); display: flex; flex-direction: column; gap: 12px; align-items: stretch;
    background: var(--bg1); border: 1px solid var(--line); border-radius: var(--r4); padding: 32px 28px;
    box-shadow: var(--shadow);
  }
  img { border-radius: 16px; align-self: center; }
  h1 { text-align: center; font-size: var(--fs-xl); letter-spacing: .02em; }
  h2 { text-align: center; font-size: var(--fs-sm); color: var(--tx1); font-weight: 500; margin-bottom: 8px; }
  .err { color: var(--err); font-size: var(--fs-sm); text-align: center; }
  .code { text-align: center; font-size: 34px; font-weight: 700; letter-spacing: .06em; font-variant-numeric: tabular-nums; user-select: all; }
  .how { text-align: center; font-size: var(--fs-sm); color: var(--tx1); line-height: 1.6; }
  .switch { color: var(--tx1); font-size: var(--fs-sm); margin-top: 4px; }
  .switch b { color: var(--accent); }
</style>
