import { headers } from 'next/headers';

import { getAuth } from '@/core/auth';
import { importMaterialFromUrl } from '@/modules/materials/service';
import { hasPermission } from '@/modules/rbac/service';
import { enforceMinIntervalRateLimit } from '@/lib/rate-limit';
import { respData, respErr } from '@/lib/resp';

// URL transfer: download server-side, re-store under material/ and index it.
// The server refuses private-network targets and checks every redirect hop
// (SSRF mitigations live in the service, see design doc P2.2c).

async function checkAdmin() {
  const auth = getAuth();
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) throw new Error('Unauthorized');
  const isAdmin = await hasPermission(session.user.id, 'admin.*');
  if (!isAdmin) throw new Error('Forbidden');
  return session;
}

export async function POST(req: Request) {
  const limited = enforceMinIntervalRateLimit(req, {
    intervalMs: 1000,
    keyPrefix: 'admin-materials-import',
  });
  if (limited) return limited;

  try {
    const session = await checkAdmin();
    const { url, tags } = (await req.json()) as {
      url?: string;
      tags?: unknown;
    };
    if (!url || !/^https?:\/\//i.test(url)) {
      return respErr('A http(s) url is required');
    }

    const { material, deduped } = await importMaterialFromUrl({
      url,
      tags,
      createdBy: session.user.id,
    });
    return respData({ material, deduped });
  } catch (error: any) {
    return respErr(error?.message || 'Import failed');
  }
}
