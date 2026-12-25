<script>
  /** What belongs to the song as a whole: its name (with ideas), who sings to whom, its artist. */
  import { song, actions } from '../../lib/song.js';
  import { working, mine, runExtra } from '../../lib/create.js';
  import { genRun } from '../../lib/genState.js';
  import { lock, VOICE_OPTS, pickVoice } from '../../lib/songTools.js';
  import { t } from '../../lib/i18n.js';
  import ArtistBar from '../panel/ArtistBar.svelte';
  import TitlesOut from '../panel/TitlesOut.svelte';
</script>

<label class="s-fld"><span>{$t('shTitle')}</span>
  <input class="field big" dir={$song.title ? 'auto' : undefined} value={$song.title} placeholder={$t('untitled')} oninput={e => actions.setTitle(e.target.value)} /></label>
<div><button class="s-ctl" onclick={() => runExtra('titles')} disabled={$working && $mine?.mode !== 'titles'}>{$t($mine?.mode === 'titles' ? 'aiStop' : 'shIdeas')}</button>
  {#if $genRun && $mine?.mode !== 'titles'}<small class="s-why">{$t($mine ? 'stWriting' : 'genBusyElse')}</small>{/if}</div>
<TitlesOut />
<h3>{$t('vpLabel')}</h3>
<div class="s-seg wrap" title={$t('vpTitle')}>
  {#each VOICE_OPTS as [v, k]}<button class:on={$song.voice === v} aria-pressed={$song.voice === v} disabled={$lock} onclick={() => pickVoice($song.voice === v ? '' : v)}>{$t(k)}</button>{/each}
</div>
<ArtistBar />
