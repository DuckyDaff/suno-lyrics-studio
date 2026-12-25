<script>
  /** One line that says how Claude writes now: model, nikud, preparing for Suno, signature. */
  import { settings } from '../../lib/settings.js';
  import { activeArtist } from '../../lib/artists.js';
  import { t } from '../../lib/i18n.js';
  const parts = $derived([
    $t($settings.aiModel === 'fast' ? 'wrFast' : 'wrBest'),
    $settings.autoNikud && $t('wrNikud'), $settings.autoSunoFix && $t('wrFix'),
    $settings.producerTagOn && ($activeArtist?.tag || $settings.producerTag || '').trim() && $t('wrTag'),
  ].filter(Boolean));
</script>{parts.join(', ')}
