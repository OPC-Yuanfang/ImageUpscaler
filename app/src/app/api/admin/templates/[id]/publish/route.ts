import { headers } from 'next/headers';

import { getAuth } from '@/core/auth';
import { hasPermission } from '@/modules/rbac/service';
import * as templatesService from '@/modules/templates/service';
import { respData, respErr, respOk } from '@/lib/resp';

async function checkAdmin() {
  const auth = getAuth();
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) throw new Error('Unauthorized');
  const isAdmin = await hasPermission(session.user.id, 'admin.*');
  if (!isAdmin) throw new Error('Forbidden');
  return session;
}

/** Publish: validates cover/spec/pipeline/model/term references, snapshots a revision. */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await checkAdmin();
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const comment = typeof body.comment === 'string' ? body.comment : undefined;
    const result = await templatesService.publish(session.user.id, id, comment);
    return respData(result);
  } catch (error: any) {
    return respErr(error.message || 'Internal error');
  }
}

/** Unpublish: back to draft, keeps revisions. */
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await checkAdmin();
    const { id } = await params;
    const result = await templatesService.unpublish(id);
    return respData(result);
  } catch (error: any) {
    return respErr(error.message || 'Internal error');
  }
}
