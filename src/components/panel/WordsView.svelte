<script>
  /** Lyrics that are not in the song yet, as the parts they will become (the new design). */
  import { parseLyrics } from '../../lib/lyricsParse.js';
  import { sectionColor } from '../../lib/sections.js';
  import { sectionLabel } from '../../lib/strip.js';
  import { lang } from '../../lib/i18n.js';

  let { text = '' } = $props();
  const secs = $derived(parseLyrics(text));
</script>

{#each secs as s, i (i)}
  {@const label = sectionLabel(s.name, $lang)}
  <section style="--c:{sectionColor(s.name)}">
    <header><b>{label}</b>{#if label !== s.name}<span class="mono" dir="ltr">[{s.name}]</span>{/if}</header>
    {#if s.text.trim()}<p>{#each s.text.trim().split('\n') as l, k (k)}<span dir="auto">{l || ' '}</span>{/each}</p>{/if}
  </section>
{:else}{text}{/each}

<style>
  section { white-space: normal; border-radius: var(--r2); background: var(--bg1); overflow: hidden; }
  section + section { margin-top: 8px; }
  header { display: flex; align-items: center; gap: 9px; min-height: 34px; padding: 0 14px; background: color-mix(in srgb, var(--c) 26%, var(--bg1)); border-inline-start: 5px solid var(--c); font: 700 15px/1.3 var(--font-ui); }
  header .mono { font-size: 13px; font-weight: 500; color: var(--tx1); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  p { padding: 7px 18px 9px; font: inherit; }
  p span { display: block; min-height: 1.8em; white-space: pre-wrap; overflow-wrap: break-word; }
  @media (max-width: 1100px) { p { padding-inline: 14px; } }
</style>
