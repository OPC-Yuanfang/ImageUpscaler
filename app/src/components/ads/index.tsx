import { getAllConfigs } from '@/modules/config/service';
import { GatedScript } from '@/components/consent/gated-script';

import { Adsense } from './adsense';

// Server component — reads the merged env+DB config (1h-cached in the
// config service) and renders whichever ads provider has a non-empty ID
// configured. Drop this into the root layout's <body> next to <Analytics />.
//
// Consent gating: the AdSense loader runs personalized ads and is treated
// as "marketing" — with the cookie consent feature on (default) it loads
// only after the visitor opts in. The google-adsense-account <meta> stays
// unconditioned (it stores nothing). cookie_consent_enabled="false"
// restores always-on injection.
export async function Ads() {
  const configs = await getAllConfigs();
  const adsenseCode = configs.adsense_code?.trim();

  if (!adsenseCode) return null;

  const consentEnabled = configs.cookie_consent_enabled !== 'false';

  return (
    <>
      <meta name="google-adsense-account" content={adsenseCode} />
      {consentEnabled ? (
        <GatedScript
          id="adsense-loader"
          category="marketing"
          src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${adsenseCode}`}
        />
      ) : (
        <Adsense adId={adsenseCode} />
      )}
    </>
  );
}
