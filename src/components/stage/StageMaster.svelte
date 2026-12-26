<script>
  /** Stage 5, after Suno: the song comes back as a file, and gets its sound in the mastering desk. */
  import { settings, setSetting } from '../../lib/settings.js';
  import { deskOffer, connectDesk } from '../../lib/desk.js';
  import { toast } from '../../lib/toast.js';
  import { t } from '../../lib/i18n.js';

  let typed = $state('');
  const host = a => a.replace(/^https?:\/\//, '');
  function connect(a) { if (connectDesk(a)) { typed = ''; toast($t('maDone'), 'success'); } else toast($t('maBad'), 'error', 6000); }
</script>

<h2>{$t('stMaster')}</h2>
<p class="lead">{$t('maWhat')}</p>

{#if $deskOffer}
  <div class="offer"><b>{$t('maOffer')}</b><bdi dir="ltr">{host($deskOffer)}</bdi>
    <div class="two"><button class="s-ctl yes" onclick={() => connect($deskOffer)}>{$t('maYes')}</button><button class="s-ctl" onclick={() => deskOffer.set('')}>{$t('maNo')}</button></div></div>
{/if}

{#if $settings.deskUrl}
  <ol><li>{$t('maStep1')}</li><li>{$t('maStep2')}</li><li>{$t('maStep3')}</li></ol>
  <div class="s-row"><b>{$t('maAt')}</b><span dir="ltr">{host($settings.deskUrl)}</span></div>
  <div><button class="s-ctl" onclick={() => setSetting('deskUrl', '')}>{$t('maOff')}</button></div>
{:else if !$deskOffer}
  <p>{$t('maHow')}</p>
  <form onsubmit={e => { e.preventDefault(); connect(typed); }}>
    <label for="desk-at">{$t('maAt')}</label>
    <div class="two"><input id="desk-at" dir="ltr" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" bind:value={typed} placeholder="https://….ts.net:8451" /><button class="s-ctl" disabled={!typed.trim()}>{$t('maYes')}</button></div>
  </form>
{/if}
<p class="small">{$t('maNote')}</p>

<style>
  p { font-size: 15px; line-height: 1.55; color: var(--tx1); margin: 0; }
  .lead { color: var(--tx0); }
  .small { font-size: 13px; color: var(--tx2); }
  ol { margin: 0; padding-inline-start: 22px; display: grid; gap: 8px; font-size: 15px; line-height: 1.5; color: var(--tx0); }
  li::marker { font-weight: 700; color: var(--tx2); }
  .offer { display: grid; gap: 8px; padding: 14px; border-radius: var(--r2); background: var(--bg2); }
  .offer bdi { font-size: 14px; color: var(--tx1); overflow-wrap: anywhere; text-align: start; }
  .two { display: flex; gap: 8px; }
  .yes { background: var(--tx0); color: var(--bg0); }
  form { display: grid; gap: 6px; }
  label { font-size: 14px; font-weight: 600; color: var(--tx1); }
  input { flex: 1; min-width: 0; min-height: 44px; padding: 0 12px; font-size: 16px; border-radius: var(--r2); border: 1px solid var(--line); background: var(--bg2); color: var(--tx0); }
</style>
