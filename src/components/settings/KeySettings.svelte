<script>
  /** The Anthropic key of the whole site: whether it works, and a place to put a new one. */
  import { onMount } from 'svelte';
  import { user } from '../../lib/auth.js';
  import { keyState, saveKey, dropKey } from '../../lib/aiKey.js';
  import { errMsg } from '../../lib/aiError.js';
  import { t } from '../../lib/i18n.js';
  import { toast } from '../../lib/toast.js';
  import Button from '../ui/Button.svelte';

  /* here the way out is right below, so the state is told without it */
  const WORDS = { ok: 'keyOk', unknown: 'keyUnknown', bad_api_key: 'keyBad', no_api_key: 'keyNone' };
  const admin = $derived($user?.role === 'admin');
  let now = $state(null);        // the key in use, as the server describes it
  let key = $state('');
  let busy = $state(false);
  let bad = $state('');          // why the last try did not work

  async function act(job, done) {
    busy = true; bad = '';
    try { now = await job(); done?.(); }
    catch (e) { bad = errMsg(e.code); }
    busy = false;
  }
  onMount(() => { if (admin) act(keyState); });
  function save(e) {
    e.preventDefault();
    if (busy || !key.trim()) return;
    act(() => saveKey(key.trim()), () => { key = ''; now.state === 'ok' ? toast($t('keySaved'), 'success', 4000) : toast($t('keySavedBut') + ' ' + errMsg(now.state), 'error', 7000); });
  }
  function drop() { if (confirm($t('keyDropAsk'))) act(dropKey, () => toast($t('keyDropped'))); }
</script>

<section class="card" id="ai-key">
  <h3><span class="emj">🔑</span> {$t('keyTitle')}</h3>
  {#if !admin}
    <p class="faint">{$t('keyAdmin')}</p>
  {:else}
    <p class="st" class:ok={now?.state === 'ok'} class:no={now && !['ok', 'unknown'].includes(now.state)} role="status">
      {#if busy && !now}{$t('keyChecking')}
      {:else if now}{WORDS[now.state] ? $t(WORDS[now.state]) : errMsg(now.state)}{#if now.tail}<small>{$t('keyTail')}<bdi class="mono">{now.tail}</bdi></small>{/if}{/if}
    </p>
    <ol class="steps">
      <li>{$t('keyStep1')} <a href="https://platform.claude.com/keys/api-keys" target="_blank" rel="noopener noreferrer">{$t('keyLink')}</a></li>
      <li>{$t('keyStep2')}</li>
      <li>{$t('keyStep3')}</li>
    </ol>
    <form class="row" onsubmit={save}>
      <!-- (not a password field: the browser would offer the site's own password, and to keep the key) -->
      <input class="field hid" dir="ltr" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" data-1p-ignore data-lpignore="true" data-bwignore
             aria-label={$t('keyTitle')} placeholder="sk-ant-..." bind:value={key} disabled={busy} />
      <Button type="submit" variant="primary" disabled={busy || !key.trim()}>{$t(busy && key ? 'keyTesting' : 'keySave')}</Button>
    </form>
    {#if bad}<p class="st no" role="alert">{bad}</p>{/if}
    <p class="faint small">{$t('keyNote')}</p>
    {#if now?.source === 'saved'}<div><Button size="sm" onclick={drop} disabled={busy}>{$t('keyDrop')}</Button></div>{/if}
  {/if}
</section>

<style>
  .card { padding: 18px; display: flex; flex-direction: column; gap: 10px; }
  h3 { font-size: var(--fs-sm); font-weight: 700; color: var(--tx1); }
  .st { font-weight: 600; min-height: 1.5em; }
  .st small { margin-inline-start: 10px; font-weight: 400; color: var(--tx2); }
  .st.ok { color: var(--ok); }
  .st.no { color: var(--err); }
  .steps { padding-inline-start: 20px; display: flex; flex-direction: column; gap: 6px; font-size: var(--fs-sm); line-height: 1.6; }
  .steps a { color: var(--tx0); font-weight: 600; text-decoration: underline; text-underline-offset: 3px; }
  .row { display: flex; gap: 8px; }
  .row .field { flex: 1; min-width: 0; }
  .hid:not(:placeholder-shown) { -webkit-text-security: disc; }
  .small { font-size: var(--fs-xs); line-height: 1.5; }
</style>
