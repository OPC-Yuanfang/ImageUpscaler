import { headers } from 'next/headers';

import { getAuth } from '@/core/auth';
import { hasPermission } from '@/modules/rbac/service';
import * as templatesService from '@/modules/templates/service';
import { respData, respErr } from '@/lib/resp';

async function checkAdmin() {
  const auth = getAuth();
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) throw new Error('Unauthorized');
  const isAdmin = await hasPermission(session.user.id, 'admin.*');
  if (!isAdmin) throw new Error('Forbidden');
  return session;
}

/** Restore config fields from a revision snapshot (content only). */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await checkAdmin();
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    if (typeof body.revisionId !== 'string' || !body.revisionId) {
      return respErr('revisionId is required');
    }
    const result = await templatesService.rollback(
      session.user.id,
      id,
      body.revisionId
    );
    return respData(result);
  } catch (error: any) {
    return respErr(error.message || 'Internal error');
  }
}
