import { and, count, desc, eq, like, type SQL } from 'drizzle-orm';

import { db } from '@/core/db';
import { aiModel, template } from '@/config/db/schema';
import { getUuid } from '@/lib/hash';

type NewAiModel = typeof aiModel.$inferInsert;

export async function list(params: {
  provider?: string;
  capability?: string;
  status?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}) {
  const {
    provider,
    capability,
    status,
    search,
    page = 1,
    pageSize = 50,
  } = params;
  const offset = (page - 1) * pageSize;

  const conditions: SQL[] = [];
  if (provider) conditions.push(eq(aiModel.provider, provider));
  if (capability) conditions.push(eq(aiModel.capability, capability));
  if (status) conditions.push(eq(aiModel.status, status));
  if (search) {
    conditions.push(like(aiModel.id, `%${search}%`)!);
  }
  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const [totalResult] = await db()
    .select({ count: count() })
    .from(aiModel)
    .where(where);
  const items = await db()
    .select()
    .from(aiModel)
    .where(where)
    .orderBy(desc(aiModel.createdAt))
    .limit(pageSize)
    .offset(offset);

  return { items, total: totalResult.count };
}

export async function getById(id: string) {
  const [row] = await db()
    .select()
    .from(aiModel)
    .where(eq(aiModel.id, id))
    .limit(1);
  return row;
}

export async function create(data: {
  id: string;
  provider: string;
  capability: string;
  displayName: string;
  notes?: string | null;
  spec?: string | null;
}) {
  const model: NewAiModel = {
    id: data.id,
    provider: data.provider,
    capability: data.capability,
    displayName: data.displayName,
    notes: data.notes || null,
    spec: data.spec || null,
  };
  const [result] = await db().insert(aiModel).values(model).returning();
  return result;
}

export async function update(
  id: string,
  data: {
    displayName?: string;
    status?: string;
    notes?: string | null;
    spec?: string | null;
  }
) {
  const [result] = await db()
    .update(aiModel)
    .set(data)
    .where(eq(aiModel.id, id))
    .returning();
  return result;
}

export async function remove(id: string) {
  // Refuse to delete a model still referenced by any template pipeline.
  const [ref] = await db()
    .select({ count: count() })
    .from(template)
    .where(like(template.pipeline, `%"${id}"%`));
  if (ref.count > 0) {
    throw new Error(`Model is referenced by ${ref.count} template(s)`);
  }
  await db().delete(aiModel).where(eq(aiModel.id, id));
}

/** Ids of active models, for publish-time validation. */
export async function activeModelIds() {
  const rows = await db()
    .select({ id: aiModel.id })
    .from(aiModel)
    .where(eq(aiModel.status, 'active'));
  return new Set(rows.map((r: { id: string }) => r.id));
}
