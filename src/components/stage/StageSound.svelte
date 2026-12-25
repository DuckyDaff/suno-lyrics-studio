<script>
  /** Stage 2, the sound: genre, Style, structure, a mix of styles. */
  import { genState as g } from '../../lib/genState.js';
  import { settings } from '../../lib/settings.js';
  import { song } from '../../lib/song.js';
  import { modal } from '../../lib/ui.js';
  import { styleBpm, buildFields } from '../../lib/create.js';
  import { FORM_GROUPS } from '../../lib/data/forms.js';
  import { mode, sub } from '../../lib/stage.js';
  import { t } from '../../lib/i18n.js';
  import StyleBox from '../panel/StyleBox.svelte';
  import StructureBuilder from '../panel/StructureBuilder.svelte';
  import MixBox from '../panel/MixBox.svelte';
</script>

<h2>{$t('stSound')}</h2>
{#if $mode === 'cover'}<p class="s-note">{$t('sdCoverNote')}</p>{/if}
<label class="s-fld"><span>{$t('sdGenre')}</span>
  <select class="field" bind:value={$g.form}>{#each FORM_GROUPS as fg}<optgroup label={$settings.lang === 'he' ? fg.he : fg.en}>{#each fg.items as f}<option value={f}>{f}</option>{/each}</optgroup>{/each}</select></label>
<StyleBox {buildFields} />
<div class="s-btns">
  <button class="s-ctl" onclick={() => sub.set('tags')}>{$t('sdTags')}</button>
  <button class="s-ctl" onclick={() => modal.set('templates')}>{$t('templates')}</button>
</div>
<StructureBuilder styleBpm={$styleBpm} />
<label class="s-chk"><input type="checkbox" bind:checked={$g.useStructure} /> <span>{$t('aiUseStructure')} <small dir="ltr">{$song.sections.map(x => x.name).join(' · ')}</small></span></label>
<MixBox />
