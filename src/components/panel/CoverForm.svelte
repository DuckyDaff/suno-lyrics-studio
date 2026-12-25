<script>
  /** 🎤 What to cover and how: the source song, the recipe, how much to touch the words. */
  import { songList } from '../../lib/songs.js';
  import { settings } from '../../lib/settings.js';
  import { coverState as cv, setCover } from '../../lib/coverState.js';
  import { RECIPES, TOUCH, COVER_LANGS, recipe as getRecipe } from '../../lib/coverRecipes.js';
  import { GENRES, GENRE_GROUPS } from '../../lib/data/genres.js';
  import { source } from '../../lib/coverRun.js';
  import { t } from '../../lib/i18n.js';

  const rec = $derived(getRecipe($cv.recipe));
  const groups = GENRE_GROUPS.map(g => ({ g, items: GENRES.filter(x => x.group === g) }));
</script>

<div class="block">
  <div class="lbl">{$t('cvSource')}</div>
  <div class="seg">
    <button class:on={$cv.source === 'library'} aria-pressed={$cv.source === 'library'} onclick={() => setCover({ source: 'library' })}><span class="emj">📚</span> {$t('cvSrcLibrary')}</button>
    <button class:on={$cv.source === 'paste'} aria-pressed={$cv.source === 'paste'} onclick={() => setCover({ source: 'paste' })}><span class="emj">📋</span> {$t('cvSrcPaste')}</button>
    <button class:on={$cv.source === 'idea'} aria-pressed={$cv.source === 'idea'} onclick={() => setCover({ source: 'idea' })}><span class="emj">💡</span> {$t('cvSrcIdea')}</button>
  </div>
  {#if $cv.source === 'library'}
    <select class="field" bind:value={$cv.songId}>
      <option value="">{$t('cvPick')}</option>
      {#each $songList as s (s.id)}<option value={s.id}>{s.title || $t('untitled')} · {$t('sectionsN', { n: (s.sections || []).length })}</option>{/each}
    </select>
    {#if $source.song && !$source.lyrics.trim()}<p class="warn">{$t('cvNoLyrics')}</p>{/if}
    {#if $source.song?.coverOf}<p class="faint small">{$t($source.song.coverOf.tr ? 'trOf' : 'cvCoverOf')}: {$source.song.coverOf.title}</p>{/if}
  {:else if $cv.source === 'paste'}
    <input class="field" placeholder={$t('cvPasteTitle')} bind:value={$cv.title} />
    <textarea class="field" rows="7" placeholder={$t('cvPasteLyrics')} bind:value={$cv.lyrics} dir={$cv.lyrics ? 'auto' : undefined}></textarea>
  {:else}
    <textarea class="field" rows="3" placeholder={$t('cvIdeaPh')} bind:value={$cv.idea}></textarea>
  {/if}
</div>

<div class="block">
  <div class="lbl">{$t('cvRecipe')}</div>
  <div class="chips">
    {#each RECIPES as r (r.id)}<button class="chip" class:on={$cv.recipe === r.id} aria-pressed={$cv.recipe === r.id} onclick={() => setCover({ recipe: r.id })} title={r.en}>{$settings.lang === 'he' ? r.he : r.en}</button>{/each}
  </div>
  {#if rec.needsTarget}
    <div class="lbl">{$t('cvTarget')}</div>
    <div class="row">
      <select class="field" bind:value={$cv.targetFamily}>
        <option value="">—</option>
        {#each groups as gr}<optgroup label={gr.g}>{#each gr.items as g}<option value={g.id}>{g.label}</option>{/each}</optgroup>{/each}
      </select>
      <input class="field" placeholder={$t('cvTargetFree')} bind:value={$cv.targetText} dir="ltr" />
    </div>
  {/if}
  {#if rec.needsSecond}
    <select class="field" bind:value={$cv.secondId}>
      <option value="">{$t('cvPickSecond')}</option>
      {#each $songList as s (s.id)}{#if s.id !== $cv.songId}<option value={s.id}>{s.title || $t('untitled')}</option>{/if}{/each}
    </select>
  {/if}
  {#if rec.needsTopic}<input class="field" placeholder={$t('cvTopic')} bind:value={$cv.topic} />{/if}
</div>

<div class="block">
  <div class="lbl">{$t('cvTouch')}</div>
  <div class="seg">
    {#each TOUCH as tc (tc.id)}<button class:on={$cv.touch === tc.id} aria-pressed={$cv.touch === tc.id} onclick={() => setCover({ touch: tc.id })}>{$settings.lang === 'he' ? tc.he : tc.en}</button>{/each}
  </div>
  <div class="row">
    <label class="lbl2">{$t('cvLang')} <select class="field" bind:value={$cv.language}>{#each COVER_LANGS as l}<option value={l}>{l}</option>{/each}</select></label>
  </div>
  <textarea class="field" rows="2" placeholder={$t('cvNotes')} bind:value={$cv.notes}></textarea>
  <p class="faint small">{$t('cvHint')}</p>
</div>

<style>
  .block { display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: var(--r3); background: var(--bg1); border: 1px solid var(--line); }
  .lbl { font-size: var(--fs-xs); font-weight: 700; color: var(--tx1); }
  .lbl2 { display: flex; align-items: center; gap: 8px; font-size: var(--fs-xs); font-weight: 700; color: var(--tx1); }
  .field { width: 100%; padding: 8px 10px; border-radius: var(--r2); background: var(--bg2); border: 1px solid var(--line); color: var(--tx0); font-size: var(--fs-sm); }
  textarea.field { resize: vertical; line-height: 1.55; }
  .row { display: flex; gap: 8px; flex-wrap: wrap; }
  .row .field { flex: 1; min-width: 160px; }
  .seg { display: flex; gap: 6px; flex-wrap: wrap; }
  .seg button { padding: 7px 12px; border-radius: var(--pill); background: var(--bg2); border: 1px solid var(--line); color: var(--tx1); font-size: var(--fs-sm); font-weight: 600; }
  .seg button.on { background: var(--accent-bg); border-color: var(--accent-bd); color: var(--accent); }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip { padding: 6px 11px; border-radius: var(--pill); background: var(--bg2); border: 1px solid var(--line); color: var(--tx1); font-size: var(--fs-xs); font-weight: 600; }
  .chip.on { background: var(--accent-bg); border-color: var(--accent); color: var(--accent); }
  .warn { font-size: var(--fs-xs); color: var(--warn); font-weight: 700; }
  .small { font-size: var(--fs-xs); line-height: 1.5; }
</style>
