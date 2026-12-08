import { headers } from 'next/headers';

import { getAuth } from '@/core/auth';
import { hasPermission } from '@/modules/rbac/service';
import * as templatesService from '@/modules/templates/service';
import {
  templatePayloadSchema,
  zodErrorMessage,
} from '@/modules/templates/validation';
import { respData, respErr, respPage } from '@/lib/resp';

async function checkAdmin() {
  const auth = getAuth();
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) throw new Error('Unauthorized');
  const isAdmin = await hasPermission(session.user.id, 'admin.*');
  if (!isAdmin) throw new Error('Forbidden');
  return session;
}

export async function GET(req: Request) {
  try {
    await checkAdmin();
    const { searchParams } = new URL(req.url);
    const page = Math.max(1, parseInt(searchParams.get('page') || '1'));
    const pageSize = Math.min(
      100,
      Math.max(1, parseInt(searchParams.get('pageSize') || '20'))
    );
    const status = searchParams.get('status') || undefined;
    const search = searchParams.get('search') || undefined;

    const { items, total } = await templatesService.list({
      status,
      search,
      page,
      pageSize,
    });
    return respPage(items, total);
  } catch (error: any) {
    return respErr(error.message || 'Internal error');
  }
}

export async function POST(req: Request) {
  try {
    const session = await checkAdmin();
    const body = await req.json();
    const payload = templatePayloadSchema.safeParse(body);
    if (!payload.success) return respErr(zodErrorMessage(payload.error));
    const result = await templatesService.create(session.user.id, payload.data);
    return respData(result);
  } catch (error: any) {
    return respErr(error.message || 'Internal error');
  }
}
