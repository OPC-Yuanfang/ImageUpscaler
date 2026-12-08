import { respData } from '@/lib/resp';

export const dynamic = 'force-dynamic';

// Regions whose privacy law requires prior consent for non-essential
// cookies: EEA + EFTA states, the UK (UK GDPR / PECR), and Switzerland.
const CONSENT_REGIONS = new Set([
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR',
  'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK',
  'SI', 'ES', 'SE', 'IS', 'LI', 'NO', 'GB', 'UK', 'CH',
]);

// Client-facing half of the consent geo-gate. The banner calls this once
// per session (cached in sessionStorage by the provider) before deciding
// whether to prompt. Missing country header (local dev, non-CF proxies)
// falls back to showing the banner — the conservative default.
export async function GET(request: Request) {
  const region = (request.headers.get('cf-ipcountry') || '').toUpperCase();

  return respData(
    {
      region: region || null,
      show_banner: region ? CONSENT_REGIONS.has(region) : true,
    },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } }
  );
}
