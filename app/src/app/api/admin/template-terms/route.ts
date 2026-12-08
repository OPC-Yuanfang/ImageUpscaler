import { headers } from 'next/headers';

import { getAuth } from '@/core/auth';
import { hasPermission } from '@/modules/rbac/service';
import * as terms from '@/modules/templates/terms';
import {
  templateTermPayloadSchema,
  zodErrorMessage,
} from '@/modules/templates/validation';
import { respData, respErr, respOk, respPage } from '@/lib/resp';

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

    // ?all=true&type=template_category → active terms for editor dropdowns
    if (searchParams.get('all') === 'true') {
      const type = searchParams.get('type') || terms.TermType.CATEGORY;
      const items = await terms.listActive(type);
      return respData(items);
    }

    const page = Math.max(1, parseInt(searchParams.get('page') || '1'));
    const pageSize = Math.min(
      100,
      Math.max(1, parseInt(searchParams.get('pageSize') || '20'))
    );
    const type = searchParams.get('type') || undefined;
    const status = searchParams.get('status') || undefined;
    const search = searchParams.get('search') || undefined;

    const { items, total } = await terms.list({
      type,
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
    await checkAdmin();
    const body = await req.json();
    const payload = templateTermPayloadSchema.safeParse(body);
    if (!payload.success) return respErr(zodErrorMessage(payload.error));
    const result = await terms.create(payload.data);
    return respData(result);
  } catch (error: any) {
    return respErr(error.message || 'Internal error');
  }
}

export async function PUT(req: Request) {
  try {
    await checkAdmin();
    const body = await req.json();
    const { id, ...rest } = body;
    if (!id) return respErr('ID is required');
    const payload = templateTermPayloadSchema.safeParse(rest);
    if (!payload.success) return respErr(zodErrorMessage(payload.error));
    const result = await terms.update(id, payload.data);
    return respData(result);
  } catch (error: any) {
    return respErr(error.message || 'Internal error');
  }
}

export async function DELETE(req: Request) {
  try {
    await checkAdmin();
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) return respErr('ID is required');
    await terms.remove(id);
    return respOk();
  } catch (error: any) {
    return respErr(error.message || 'Internal error');
  }
}
