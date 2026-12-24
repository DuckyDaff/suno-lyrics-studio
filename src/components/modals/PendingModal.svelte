<script>
  /** Shown before copy / send when the lyrics just written are not in the editor: which words are meant? */
  import { t } from '../../lib/i18n.js';
  import { song } from '../../lib/song.js';
  import { pending, pendingAsk, insertPending, dismissPending } from '../../lib/pending.js';
  import { toast } from '../../lib/toast.js';
  import Button from '../ui/Button.svelte';

  const p = $derived($pending);
  const go = $derived($pendingAsk?.kind || '');
  const hasText = $derived($song.sections.some(x => (x.text || '').trim()) || !!$song.style.trim());
  const firstLines = text => text.split('\n').map(l => l.trim()).filter(l => l && !/^[[(]/.test(l)).slice(0, 2).join(' / ');
  const newLine = $derived(p ? firstLines(p.lyrics) : '');
  const oldLine = $derived(firstLines($song.sections.map(x => x.text || '').join('\n')) || $song.style.trim());

  function close() { pendingAsk.set(null); }
  function useNew() {
    const next = $pendingAsk?.go, n = insertPending();
    close();
    if (!n) return toast($t('toastNothing'), 'error');
    if (next) next(); else toast($t('toastAppliedLyrics', { n }), 'success');
  }
  function useEditor() {
    const next = $pendingAsk?.go;
    // while it is still being written the question may come again; about the Style alone it says nothing of the lyrics
    if (!p?.writing && $pendingAsk?.what !== 'style') dismissPending();
    close();
    next?.();
  }
  /* the result is gone (writing failed, another song): there is nothing left to choose */
  $effect(() => { if ($pendingAsk && !p) close(); });
  let box = $state(null);
  $effect(() => { if ($pendingAsk) box?.querySelector('button')?.focus(); });
</script>

<svelte:window onkeydown={e => { if ($pendingAsk && e.key === 'Escape') close(); }} />

{#if $pendingAsk && p}
  <div class="overlay" role="presentation" onclick={e => { if (e.target === e.currentTarget) close(); }}>
    <div class="dlg" role="dialog" aria-modal="true" aria-labelledby="pdT" bind:this={box}>
      <h2 id="pdT">{$t(p.writing ? 'pdWritingTitle' : p.kind === 'cover' ? 'pdTitleCover' : 'pdTitle')}</h2>
      {#if !p.writing}
        <div class="opt new"><span class="k">{$t('pdNew')}</span><span class="l" dir="auto">{newLine}</span></div>
      {/if}
      {#if hasText}<div class="opt"><span class="k">{$t('pdOld')}</span><span class="l" dir="auto">{oldLine}</span></div>{/if}
      {#if !p.writing && hasText && p.kind === 'gen'}<p class="faint">{$t('pdKept')}</p>{/if}
      <div class="btns">
        {#if !p.writing}<Button variant="primary" icon="check" onclick={useNew}>{$t(p.kind === 'cover' ? 'pdUseCover' : go ? 'pdUseNew' : 'pdInsert')}</Button>{/if}
        {#if hasText}<Button onclick={useEditor}>{$t(go ? 'pdUseOld' : 'pdLeave')}</Button>{/if}
        <Button variant="ghost" onclick={close}>{$t('cancel')}</Button>
      </div>
    </div>
  </div>
{/if}

<style>
  .overlay { position: fixed; inset: 0; background: rgba(0,0,0,.55); backdrop-filter: blur(3px); display: flex; align-items: center; justify-content: center; z-index: 330; padding: 18px; }
  .dlg { width: min(460px, 100%); max-height: 90dvh; overflow: auto; display: flex; flex-direction: column; gap: 10px; padding: 18px; border-radius: var(--r4); background: var(--bg1); border: 1px solid var(--line2); box-shadow: var(--shadow); }
  h2 { font-size: var(--fs-md); line-height: 1.4; }
  .opt { display: flex; flex-direction: column; gap: 3px; padding: 9px 12px; border-radius: var(--r2); background: var(--bg2); border: 1px solid var(--line); }
  .opt.new { border-color: var(--accent-bd); }
  .k { font-size: var(--fs-xs); font-weight: 700; color: var(--tx1); }
  .new .k { color: var(--accent); }
  .l { font-size: var(--fs-sm); color: var(--tx0); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  p { font-size: var(--fs-xs); line-height: 1.5; }
  .btns { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
