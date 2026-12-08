import { db } from '@/core/db';
import { consentLog } from '@/config/db/schema';
import { getUuid } from '@/lib/hash';
import { enforceMinIntervalRateLimit } from '@/lib/rate-limit';
import { respData, respErr } from '@/lib/resp';

export const dynamic = 'force-dynamic';

// Accountability log (GDPR Art. 7.1) — one row per consent decision,
// posted fire-and-forget by the consent provider. Anonymous by design:
// choices + coarse region + user agent, never an IP address.
export async function POST(request: Request) {
  const limited = enforceMinIntervalRateLimit(request, {
    intervalMs: 2000,
    keyPrefix: 'consent-log',
  });
  if (limited) return limited;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return respErr('invalid_body');
  }

  const analytics = body.analytics === true;
  const marketing = body.marketing === true;
  const source = body.source === 'gpc' ? 'gpc' : 'banner';
  const region =
    typeof body.region === 'string' && body.region
      ? body.region.slice(0, 8)
      : null;

  try {
    await db().insert(consentLog).values({
      id: getUuid(),
      analytics,
      marketing,
      source,
      country: region,
      userAgent: request.headers.get('user-agent')?.slice(0, 256) ?? null,
    });
  } catch {
    // Logging is best-effort — never surface failures to the visitor.
  }

  return respData({ ok: true });
}
