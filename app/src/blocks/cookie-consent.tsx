import { getTranslations } from 'next-intl/server';

import { getAllConfigs } from '@/modules/config/service';
import { ConsentBanner } from '@/components/consent/consent-banner';

// Block: reads i18n + config, passes everything to the client banner as
// props (the banner itself never touches translations — see blocks vs
// components in AGENTS.md).
//
// Config-aware: the banner describes reality, not defaults.
// - Feature off in admin settings → nothing renders (pre-consent behavior).
// - Neither GA nor AdSense configured → nothing to consent to (Plausible is
//   cookieless) → no banner, even in consent regions.
// - The customize panel lists only the categories an actual provider is
//   configured for, and the description matches.
export async function CookieConsent() {
  const configs = await getAllConfigs();
  if (configs.cookie_consent_enabled === 'false') return null;

  const hasGa = !!configs.google_analytics_id?.trim();
  const hasAdsense = !!configs.adsense_code?.trim();
  if (!hasGa && !hasAdsense) return null;

  const t = await getTranslations('cookies.banner');
  const descriptionKey = hasGa && hasAdsense
    ? 'description_both'
    : hasGa
      ? 'description_analytics'
      : 'description_marketing';

  return (
    <ConsentBanner
      title={t('title')}
      description={t(descriptionKey)}
      policyLabel={t('policy_label')}
      policyHref="/cookie-policy"
      showAnalytics={hasGa}
      showMarketing={hasAdsense}
      acceptAllLabel={t('accept_all')}
      rejectLabel={t('reject')}
      customizeLabel={t('customize')}
      savePreferencesLabel={t('save_preferences')}
      necessaryLabel={t('necessary_label')}
      necessaryHint={t('necessary_hint')}
      analyticsLabel={t('analytics_label')}
      analyticsHint={t('analytics_hint')}
      marketingLabel={t('marketing_label')}
      marketingHint={t('marketing_hint')}
    />
  );
}
