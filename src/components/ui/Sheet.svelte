<script>
  /** A panel over the screen (from the bottom on a phone). Escape, the close button or a click outside close it. */
  import { t } from '../../lib/i18n.js';
  import { dialog, outside } from '../../lib/dialog.js';
  import Icon from './Icon.svelte';

  let { title = '', onclose, children } = $props();
</script>

<div class="overlay" role="presentation" use:outside={onclose}>
  <div class="sheet" role="dialog" aria-modal="true" aria-label={title} tabindex="-1" use:dialog={{ close: onclose }}>
    <header><h2>{title}</h2><button class="x" onclick={onclose} title={$t('close')} aria-label={$t('close')}><Icon name="x" size={20} /></button></header>
    <div class="body">{@render children?.()}</div>
  </div>
</div>

<style>
  .overlay { position: fixed; inset: 0; z-index: 310; background: rgba(10,14,16,.6); display: flex; align-items: center; justify-content: center; padding: 24px; }
  .sheet { width: min(620px, 100%); max-height: 88dvh; display: flex; flex-direction: column; border-radius: 8px; background: var(--bg1); box-shadow: var(--shadow); outline: none; }
  header { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 18px 6px; }
  h2 { font: 700 19px/1.3 var(--font-ui); }
  .x { width: 44px; height: 44px; margin-inline-end: -12px; display: grid; place-items: center; border-radius: var(--r2); color: var(--tx1); }
  .x:hover { background: var(--bg2); color: var(--tx0); }
  .body { overflow-y: auto; padding: 6px 18px 20px; display: flex; flex-direction: column; gap: 14px; }
  .body > :global(*) { flex-shrink: 0; }
  @media (max-width: 768px) {
    .overlay { align-items: flex-end; padding: 0; }
    .sheet { width: 100%; max-height: 92dvh; border-radius: 10px 10px 0 0; padding-bottom: env(safe-area-inset-bottom, 0px); }
  }
</style>
