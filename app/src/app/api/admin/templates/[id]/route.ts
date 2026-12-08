import { headers } from 'next/headers';

import { getAuth } from '@/core/auth';
import { hasPermission } from '@/modules/rbac/service';
import * as templatesService from '@/modules/templates/service';
import {
  templatePayloadSchema,
  zodErrorMessage,
} from '@/modules/templates/validation';
import { respData, respErr, respOk } from '@/lib/resp';

async function checkAdmin() {
  const auth = getAuth();
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) throw new Error('Unauthorized');
  const isAdmin = await hasPermission(session.user.id, 'admin.*');
  if (!isAdmin) throw new Error('Forbidden');
  return session;
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await checkAdmin();
    const { id } = await params;
    const row = await templatesService.getById(id);
    if (!row) return respErr('Template not found');
    const revisions = await templatesService.listRevisions(id);
    return respData({ template: templatesService.toView(row), revisions });
  } catch (error: any) {
    return respErr(error.message || 'Internal error');
  }
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await checkAdmin();
    const { id } = await params;
    const body = await req.json();
    const payload = templatePayloadSchema.safeParse(body);
    if (!payload.success) return respErr(zodErrorMessage(payload.error));
    const result = await templatesService.update(
      id,
      payload.data,
      session.user.id
    );
    return respData(result);
  } catch (error: any) {
    return respErr(error.message || 'Internal error');
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await checkAdmin();
    const { id } = await params;
    await templatesService.remove(id);
    return respOk();
  } catch (error: any) {
    return respErr(error.message || 'Internal error');
  }
}
