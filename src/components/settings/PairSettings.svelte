<script>
  /** Lets another device in: the code it shows is typed here. */
  import { look, approve } from '../../lib/pair.js';
  import { errMsg } from '../../lib/aiError.js';
  import { t } from '../../lib/i18n.js';
  import { toast } from '../../lib/toast.js';
  import Button from '../ui/Button.svelte';

  let code = $state(''), busy = $state(false), bad = $state('');
  async function go(e) {
    e.preventDefault();
    busy = true; bad = '';
    try {
      const { device } = await look(code);
      if (confirm($t('prAsk').replace('{d}', device))) { await approve(code); code = ''; toast($t('prDone'), 'success', 5000); }
    } catch (err) { bad = errMsg(err.code); }
    busy = false;
  }
</script>

<form class="pr" onsubmit={go}>
  <label for="pair-code">{$t('prWhy')}</label>
  <div class="row">
    <input id="pair-code" class="field" dir="ltr" inputmode="numeric" autocomplete="off" maxlength="10" placeholder="0000 0000" bind:value={code} />
    <Button type="submit" size="sm" disabled={busy || code.replace(/\D/g, '').length !== 8}>{$t('prOk')}</Button>
  </div>
  {#if bad}<p class="bad" role="alert">{bad}</p>{/if}
</form>

<style>
  .pr { display: flex; flex-direction: column; gap: 10px; font-size: var(--fs-sm); line-height: 1.6; }
  .row { display: flex; gap: 8px; align-items: center; }
  input { width: 9.5em; text-align: center; letter-spacing: .08em; }
  .bad { color: var(--err); font-weight: 600; }
</style>
