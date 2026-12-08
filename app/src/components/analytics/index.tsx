import { getAllConfigs } from '@/modules/config/service';
import { GatedScript } from '@/components/consent/gated-script';

import { GoogleAnalytics } from './google-analytics';
import { Plausible } from './plausible';

// Server component — reads the merged env+DB config (1h-cached in the
// config service, so no per-request DB hit) and renders whichever
// provider scripts have non-empty IDs configured.
//
// Consent gating: with the cookie consent feature on (default), GA4 loads
// only after the visitor grants the "analytics" category (see
// components/consent/). Plausible is cookieless and loads unconditionally —
// that is the point of pairing it with GA here. Set cookie_consent_enabled
// to "false" in admin settings to restore always-on script injection.
export async function Analytics() {
  const configs = await getAllConfigs();
  const gaId = configs.google_analytics_id?.trim();
  const plausibleDomain = configs.plausible_domain?.trim();
  const plausibleSrc = configs.plausible_src?.trim();

  if (!gaId && !plausibleDomain && !plausibleSrc) return null;

  const consentEnabled = configs.cookie_consent_enabled !== 'false';

  return (
    <>
      {plausibleDomain || plausibleSrc ? (
        <Plausible domain={plausibleDomain} src={plausibleSrc || undefined} />
      ) : null}
      {gaId ? (
        consentEnabled ? (
          <>
            <GatedScript
              id="ga-loader"
              category="analytics"
              src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`}
            />
            <GatedScript
              id="ga-init"
              category="analytics"
              inline={`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${gaId}');`}
            />
          </>
        ) : (
          <GoogleAnalytics measurementId={gaId} />
        )
      ) : null}
    </>
  );
}
