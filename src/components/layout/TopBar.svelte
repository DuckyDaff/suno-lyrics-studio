<script>
  import { song, actions, canUndo, canRedo, hasContent, undo, redo } from '../../lib/song.js';
  import { settings, setSetting } from '../../lib/settings.js';
  import { SUNO_VERSIONS } from '../../lib/suno.js';
  import { t } from '../../lib/i18n.js';
  import { toast } from '../../lib/toast.js';
  import { logout } from '../../lib/auth.js';
  import { isPhone, isFold, view, homographs, modal } from '../../lib/ui.js';
  import { saveVersion, newSong as openNew } from '../../lib/songs.js';
  import { sectionRun } from '../../lib/sectionWrite.js';
  import { carryToNewSong } from '../../lib/session.js';
  import { nikudWithHomographs, nakdan } from '../../lib/hebrew/nikud.js';
  import { latinize, phonetic } from '../../lib/hebrew/translit.js';
  import { applyVoice } from '../../lib/voice.js';
  import { passBusy } from '../../lib/sectionPass.js';
  import Button from '../ui/Button.svelte';
  import Icon from '../ui/Icon.svelte';

  let menuOpen = $state(false);

  /* who sings to whom: a property of the song, so it lives next to the title */
  const VOICE_OPTS = [['m>f', 'vpMF'], ['m>m', 'vpMM'], ['f>m', 'vpFM'], ['f>f', 'vpFF']];
  async function pickVoice(v) {
    const n = await applyVoice(v);
    if (n > 0) toast($t('vpFixed', { n }), 'success');
    else if (n < 0) toast($t('toastNikudFail'), 'error');
  }

  function newSong() {
    if ($hasContent && !confirm($t('confirmNew'))) return;
    carryToNewSong();
    openNew();
    homographs.set(new Map());
    toast($t('toastNew'), 'success');
  }
  function doUndo() { undo(); toast($t('toastUndo')); }
  function doRedo() { redo(); toast($t('toastRedo')); }
  function openModal(m) { modal.set(m); menuOpen = false; }
  function snap() { saveVersion() ? toast($t('toastVersionSaved'), 'success') : toast($t('toastEmpty'), 'error'); menuOpen = false; }
  function toggleTheme() { setSetting('theme', $settings.theme === 'light' ? 'dark' : 'light'); }
  function toggleLang() { setSetting('lang', $settings.lang === 'he' ? 'en' : 'he'); }

  /* one thing at a time writes into the sections: a pass, a section being written, the voice or these tools */
  const locked = $derived(!!$passBusy || !!$sectionRun);
  async function applyAll(kind) {
    menuOpen = false;
    if (locked) return;
    const secs = $song.sections.filter(s => (s.text || '').trim());
    if (!secs.length) return toast($t('toastEmpty'), 'error');
    passBusy.set('all');
    const songId = $song.id, items = secs.map(s => ({ id: s.id, name: s.name, was: s.text })), amb = new Map();
    try {
      for (const it of items) {
        if (kind === 'nikud') { const r = await nikudWithHomographs(it.was); it.text = r.text; amb.set(it.id, r.ambiguous); }
        else if (kind === 'latin') { let src = it.was; try { src = await nakdan(it.was); } catch {} it.text = latinize(src); }
        else it.text = phonetic(it.was);
      }
      if ($song.id !== songId) return toast($t('passGone'), '', 5000);
      // one undo step; a section edited while this ran stays as the user left it
      const { skipped } = actions.putTexts(items);
      homographs.update(m => { const nm = new Map(m); for (const [id, l] of amb) if (!skipped.includes(id)) l.length ? nm.set(id, l) : nm.delete(id); return nm; });
      toast($t('toastAllDone', { n: items.length - skipped.length }), 'success');
      const kept = items.filter(it => skipped.includes(it.id)).map(it => it.name);
      if (kept.length) toast($t('keptEdited', { s: kept.join(', ') }), '', 6000);
    } catch { toast($t('toastNikudFail'), 'error'); }
    finally { passBusy.set(''); }
  }

  function clickOutside(node) {
    const h = e => { if (!node.contains(e.target)) menuOpen = false; };
    document.addEventListener('pointerdown', h, true);
    return { destroy: () => document.removeEventListener('pointerdown', h, true) };
  }
</script>

<header class="bar">
  {#if $isPhone || $isFold}
    <button class="logoBtn" onclick={() => view.set('editor')}><img class="logo" src="/icon-192.png" alt="MeloDraft" width="30" height="30" /></button>
  {/if}

  <input class="title" placeholder={$t('songTitle')} value={$song.title}
         oninput={e => actions.setTitle(e.target.value)} />

  <select class="ver voice" class:unset={!$song.voice} value={$song.voice || ''} disabled={locked}
          onchange={e => pickVoice(e.target.value)} title={$t('vpTitle')}>
    <option value="">🎙 {$isPhone ? '?' : $t('vpLabel') + '?'}</option>
    {#each VOICE_OPTS as [v, k]}<option value={v}>🎙 {$t(k)}</option>{/each}
  </select>

  {#if !$isPhone}
    <select class="ver" value={$settings.sunoVersion} onchange={e => setSetting('sunoVersion', e.target.value)} title={$t('sunoVersionHint')}>
      {#each SUNO_VERSIONS as v}<option value={v.id}>{v.label}</option>{/each}
    </select>
  {/if}

  <div class="group">
    <Button variant="ghost" icon="undo" title={$t('undo')} disabled={!$canUndo} onclick={doUndo} />
    <Button variant="ghost" icon="redo" title={$t('redo')} disabled={!$canRedo} onclick={doRedo} />
    <Button variant="ghost" icon="filePlus" title={$t('newSong')} onclick={newSong} />
  </div>

  <div class="menuWrap" use:clickOutside>
    <Button variant="ghost" icon="more" title={$t('more')} onclick={() => (menuOpen = !menuOpen)} active={menuOpen} />
    {#if menuOpen}
      <div class="menu">
        {#if $isPhone}
          <label class="mrow"><span class="mono">v</span> {$t('sunoVersion')}
            <select class="ver" value={$settings.sunoVersion} onchange={e => setSetting('sunoVersion', e.target.value)}>
              {#each SUNO_VERSIONS as v}<option value={v.id}>{v.label}</option>{/each}
            </select></label>
          <hr />
        {/if}
        <button onclick={() => openModal('import')}><Icon name="upload" size={15} /> {$t('import')}</button>
        <button onclick={() => openModal('templates')}><Icon name="grid" size={15} /> {$t('templates')}</button>
        <button onclick={snap} disabled={!$hasContent}><span class="mono">📌</span> {$t('saveVersion')}</button>
        <button onclick={() => { actions.toggleAllDir(); menuOpen = false; }}><Icon name="align" size={15} /> {$t('toggleDir')}</button>
        <hr />
        <div class="mh">{$t('menuSong')}</div>
        <button onclick={() => applyAll('nikud')} disabled={locked}><span class="mono">נ׳</span> {$t('nikudAll')}</button>
        <button onclick={() => applyAll('latin')} disabled={locked}><span class="mono">Aa</span> {$t('latinAll')}</button>
        <button onclick={() => applyAll('phonetic')} disabled={locked}><span class="mono">/ˈ/</span> {$t('phoneticAll')}</button>
        <hr />
        <button onclick={toggleLang}><Icon name="globe" size={15} /> {$t('language')} <span class="tag">{$settings.lang === 'he' ? 'HEB' : 'ENG'}</span></button>
        <button onclick={toggleTheme}><Icon name={$settings.theme === 'light' ? 'moon' : 'sun'} size={15} /> {$t('theme')}</button>
        {#if $isPhone || $isFold}
          <button onclick={() => { view.set('settings'); menuOpen = false; }}><Icon name="settings" size={15} /> {$t('navSettings')}</button>
          <button onclick={() => { view.set('songs'); menuOpen = false; }}><Icon name="music" size={15} /> {$t('navSongs')}</button>
          <button onclick={() => { view.set('kid'); menuOpen = false; }}><Icon name="user" size={15} /> {$t('navKid')}</button>
        {/if}
        <hr />
        <button class="danger" onclick={logout}><Icon name="logout" size={15} /> {$t('logout')}</button>
      </div>
    {/if}
  </div>
</header>

<style>
  .bar { height: 100%; display: flex; align-items: center; gap: 8px; padding: 0 14px; }
  .logoBtn { flex-shrink: 0; display: flex; }
  .logo { border-radius: 8px; }
  .title {
    flex: 1; min-width: 0; background: transparent; border: 1px solid transparent; border-radius: var(--r2);
    padding: 6px 10px; font-size: var(--fs-lg); font-weight: 700; color: var(--tx0);
  }
  .title:hover { background: var(--bg2); }
  .title:focus { background: var(--bg2); border-color: var(--line2); outline: none; }
  .ver {
    background: var(--bg3); border: 1px solid var(--line); border-radius: var(--r2);
    padding: 6px 8px; font-size: var(--fs-xs); font-weight: 700; color: var(--tx1); cursor: pointer; flex-shrink: 0;
  }
  .ver option { background: var(--bg2); color: var(--tx0); }
  .voice.unset { color: var(--warn); border-color: color-mix(in srgb, var(--warn) 45%, transparent); }
  .voice:disabled { opacity: .6; cursor: progress; }
  @media (max-width: 768px) { .voice { max-width: 104px; padding: 6px 4px; } }
  .mrow { display: flex; align-items: center; gap: 10px; padding: 7px 10px; font-size: var(--fs-sm); color: var(--tx0); }
  .mrow .ver { margin-inline-start: auto; }
  .group { display: flex; gap: 2px; flex-shrink: 0; }
  .menuWrap { position: relative; flex-shrink: 0; }
  .menu {
    position: absolute; top: calc(100% + 6px); inset-inline-end: 0; min-width: 220px;
    background: var(--bg2); border: 1px solid var(--line2); border-radius: var(--r3);
    box-shadow: var(--shadow); padding: 6px; z-index: 250; display: flex; flex-direction: column; gap: 2px;
    max-height: calc(100dvh - 76px); overflow-y: auto; overscroll-behavior: contain;
  }
  .menu button {
    display: flex; align-items: center; gap: 10px; width: 100%; padding: 9px 10px;
    border-radius: var(--r1); font-size: var(--fs-sm); font-weight: 500; color: var(--tx0); text-align: start;
  }
  .menu button:hover { background: var(--bg3); }
  .menu .danger { color: var(--err); }
  .menu hr { border: none; border-top: 1px solid var(--line); margin: 4px 0; }
  .mh { font-size: 10px; font-weight: 700; color: var(--tx2); padding: 4px 10px 0; letter-spacing: .05em; }
  .tag { margin-inline-start: auto; font-family: var(--font-mono); font-size: 10px; color: var(--accent); }
  @media (max-width: 768px) {
    .bar { padding: 0 8px; gap: 3px; min-width: 0; }   /* no overflow: hidden here, it cuts the ⋯ menu off */
    .group :global(button) { width: 30px; }
    .title { font-size: var(--fs-md); padding: 6px 8px; }
  }
</style>
