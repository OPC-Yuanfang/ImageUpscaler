import { and, asc, count, eq, isNull, like, or, type SQL } from 'drizzle-orm';

import { db } from '@/core/db';
import { templateTerm } from '@/config/db/schema';
import { getUuid } from '@/lib/hash';

export const TermType = {
  CATEGORY: 'template_category',
  TAG: 'template_tag',
} as const;

type NewTerm = typeof templateTerm.$inferInsert;

export async function list(params: {
  type?: string;
  status?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}) {
  const { type, status, search, page = 1, pageSize = 20 } = params;
  const offset = (page - 1) * pageSize;

  const conditions: SQL[] = [isNull(templateTerm.deletedAt)];
  if (type) conditions.push(eq(templateTerm.type, type));
  if (status) conditions.push(eq(templateTerm.status, status));
  if (search) {
    conditions.push(
      or(
        like(templateTerm.label, `%${search}%`),
        like(templateTerm.slug, `%${search}%`)
      )!
    );
  }
  const where = and(...conditions);

  const [totalResult] = await db()
    .select({ count: count() })
    .from(templateTerm)
    .where(where);
  const items = await db()
    .select()
    .from(templateTerm)
    .where(where)
    .orderBy(asc(templateTerm.sort), asc(templateTerm.slug))
    .limit(pageSize)
    .offset(offset);

  return { items, total: totalResult.count };
}

/** Active terms of one type, for editor dropdowns. */
export async function listActive(type: string) {
  return db()
    .select({
      id: templateTerm.id,
      slug: templateTerm.slug,
      label: templateTerm.label,
      sort: templateTerm.sort,
    })
    .from(templateTerm)
    .where(
      and(
        isNull(templateTerm.deletedAt),
        eq(templateTerm.type, type),
        eq(templateTerm.status, 'active')
      )
    )
    .orderBy(asc(templateTerm.sort), asc(templateTerm.slug));
}

export async function activeSlugs(type: string) {
  const rows = await listActive(type);
  return rows.map((r: { slug: string }) => r.slug);
}

export async function create(data: {
  slug: string;
  type: string;
  label: string;
  description?: string | null;
  sort?: number;
}) {
  const term: NewTerm = {
    id: getUuid(),
    slug: data.slug.toLowerCase(),
    type: data.type,
    label: data.label,
    description: data.description || null,
    sort: data.sort ?? 0,
  };
  const [result] = await db().insert(templateTerm).values(term).returning();
  return result;
}

export async function update(
  id: string,
  data: {
    slug?: string;
    label?: string;
    description?: string | null;
    status?: string;
    sort?: number;
  }
) {
  const updateData: Record<string, unknown> = { ...data };
  if (updateData.slug)
    updateData.slug = (updateData.slug as string).toLowerCase();
  const [result] = await db()
    .update(templateTerm)
    .set(updateData)
    .where(eq(templateTerm.id, id))
    .returning();
  return result;
}

export async function remove(id: string) {
  await db()
    .update(templateTerm)
    .set({ deletedAt: new Date(), status: 'hidden' })
    .where(eq(templateTerm.id, id));
}
