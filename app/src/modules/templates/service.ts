import {
  and,
  count,
  desc,
  eq,
  isNull,
  like,
  ne,
  or,
  type SQL,
} from 'drizzle-orm';

import { db } from '@/core/db';
import {
  aiTask,
  template,
  templateRevision,
  type Template,
} from '@/config/db/schema';
import {
  parseModelDescriptor,
  singleModelConfigSchema,
  templateInputSpecSchema,
  validateTemplateConfig,
} from '@/lib/ai-model-config';
import { getUuid } from '@/lib/hash';

import * as aiModels from './ai-models';
import * as terms from './terms';
import { type TemplatePayload } from './validation';

type NewTemplate = typeof template.$inferInsert;

/** Column values captured by a revision snapshot (rollback restores these). */
const SNAPSHOT_FIELDS = [
  'slug',
  'name',
  'tagline',
  'description',
  'coverUrl',
  'previewVideoUrl',
  'previewPosterUrl',
  'previewKind',
  'samples',
  'categorySlugs',
  'tagSlugs',
  'inputSpec',
  'pipeline',
  'creditCost',
  'badge',
  'sort',
  'status',
  'metadata',
] as const;

function parseJson<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

/** Row with JSON columns parsed, ready for the admin editor. */
export function toView(row: Template) {
  return {
    ...row,
    samples: parseJson<unknown[]>(row.samples, []),
    categorySlugs: parseJson<string[]>(row.categorySlugs, []),
    tagSlugs: parseJson<string[]>(row.tagSlugs, []),
    inputSpec: parseJson<Record<string, unknown>>(row.inputSpec, {
      version: 1,
      inputs: [],
      options: [],
    }),
    modelConfig: parseJson<Record<string, unknown>>(row.pipeline, {
      version: 1,
      mode: 'single',
      modelId: '',
      descriptorRevision: '',
      input: {},
    }),
    metadata: parseJson<Record<string, unknown>>(row.metadata, {}),
  };
}

function toRowValues(payload: TemplatePayload) {
  return {
    slug: payload.slug.toLowerCase(),
    name: payload.name,
    tagline: payload.tagline ?? null,
    description: payload.description ?? null,
    coverUrl: payload.coverUrl || null,
    previewVideoUrl: payload.previewVideoUrl || null,
    previewPosterUrl: payload.previewPosterUrl || null,
    previewKind: payload.previewKind,
    samples: payload.samples ? JSON.stringify(payload.samples) : null,
    categorySlugs: JSON.stringify(payload.categorySlugs ?? []),
    tagSlugs: JSON.stringify(payload.tagSlugs ?? []),
    inputSpec: JSON.stringify(payload.inputSpec),
    pipeline: JSON.stringify(payload.modelConfig),
    creditCost: payload.creditCost,
    badge: payload.badge || null,
    sort: payload.sort,
    metadata: payload.metadata ? JSON.stringify(payload.metadata) : null,
  };
}

async function appendRevision(
  row: Template,
  createdBy: string,
  comment: string
) {
  const config: Record<string, unknown> = {};
  for (const field of SNAPSHOT_FIELDS) {
    config[field] = row[field];
  }
  await db()
    .insert(templateRevision)
    .values({
      id: getUuid(),
      templateId: row.id,
      config: JSON.stringify(config),
      comment,
      createdBy,
    });
}

// ─── CRUD ────────────────────────────────────────────────────────────────────

export async function list(params: {
  status?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}) {
  const { status, search, page = 1, pageSize = 20 } = params;
  const offset = (page - 1) * pageSize;

  const conditions: SQL[] = [isNull(template.deletedAt)];
  if (status && status !== 'all') conditions.push(eq(template.status, status));
  if (search) {
    conditions.push(
      or(
        like(template.name, `%${search}%`),
        like(template.slug, `%${search}%`)
      )!
    );
  }
  const where = and(...conditions);

  const [totalResult] = await db()
    .select({ count: count() })
    .from(template)
    .where(where);
  const items = await db()
    .select()
    .from(template)
    .where(where)
    .orderBy(desc(template.updatedAt))
    .limit(pageSize)
    .offset(offset);

  return { items, total: totalResult.count };
}

export async function getById(id: string) {
  const [row] = await db()
    .select()
    .from(template)
    .where(and(eq(template.id, id), isNull(template.deletedAt)))
    .limit(1);
  return row;
}

async function assertSlugAvailable(slug: string, excludeId?: string) {
  const conditions: SQL[] = [
    eq(template.slug, slug.toLowerCase()),
    isNull(template.deletedAt),
  ];
  if (excludeId) conditions.push(ne(template.id, excludeId));
  const [row] = await db()
    .select({ id: template.id })
    .from(template)
    .where(and(...conditions))
    .limit(1);
  if (row) throw new Error(`Slug "${slug}" is already used`);
}

export async function create(userId: string, payload: TemplatePayload) {
  await assertSlugAvailable(payload.slug);
  const values: NewTemplate = {
    id: getUuid(),
    ...toRowValues(payload),
    status: 'draft',
    createdBy: userId,
  };
  const [row] = await db().insert(template).values(values).returning();
  await appendRevision(row, userId, 'Created');
  return row;
}

export async function update(
  id: string,
  payload: TemplatePayload,
  userId: string
) {
  const existing = await getById(id);
  if (!existing) throw new Error('Template not found');
  await assertSlugAvailable(payload.slug, id);

  const [row] = await db()
    .update(template)
    .set(toRowValues(payload))
    .where(eq(template.id, id))
    .returning();

  // Editing a published template changes the live config — snapshot it.
  if (existing.status === 'published') {
    await appendRevision(row, userId, 'Updated (published)');
  }
  return row;
}

export async function remove(id: string) {
  await db()
    .update(template)
    .set({ status: 'archived', deletedAt: new Date() })
    .where(eq(template.id, id));
}

// ─── publish / rollback / usage ──────────────────────────────────────────────

export async function publish(userId: string, id: string, comment?: string) {
  const row = await getById(id);
  if (!row) throw new Error('Template not found');
  if (!row.coverUrl) throw new Error('Cover image is required to publish');

  const inputSpec = templateInputSpecSchema.safeParse(
    parseJson<unknown>(row.inputSpec, null)
  );
  if (!inputSpec.success) {
    throw new Error(`inputSpec invalid: ${row.slug} needs valid input spec`);
  }
  const modelConfig = singleModelConfigSchema.safeParse(
    parseJson<unknown>(row.pipeline, null)
  );
  if (!modelConfig.success) {
    throw new Error(
      `modelConfig invalid: ${row.slug} needs a valid model config`
    );
  }
  if (!modelConfig.data.modelId) {
    throw new Error(`modelConfig invalid: ${row.slug} has no model selected`);
  }

  // The referenced model must exist, be active, and carry a valid descriptor;
  // the full config is then validated against that descriptor (doc §6.4 —
  // the server is the final validator).
  const model = await aiModels.getById(modelConfig.data.modelId);
  if (!model || model.status !== 'active') {
    throw new Error(`Unknown or inactive model: ${modelConfig.data.modelId}`);
  }
  const descriptor = parseModelDescriptor(model.spec);
  if (!descriptor) {
    throw new Error(
      `Model ${modelConfig.data.modelId} has no valid descriptor — register its parameters first`
    );
  }
  const check = validateTemplateConfig(
    descriptor,
    modelConfig.data,
    inputSpec.data
  );
  if (!check.ok) {
    const detail = check.issues
      .map((i) => `${i.path}: ${i.message}`)
      .join('; ');
    throw new Error(`modelConfig invalid: ${detail}`);
  }

  // Category/tag slugs must exist and be active in the term table.
  const categorySlugs = parseJson<string[]>(row.categorySlugs, []);
  const tagSlugs = parseJson<string[]>(row.tagSlugs, []);
  const [activeCategories, activeTags] = await Promise.all([
    terms.activeSlugs(terms.TermType.CATEGORY),
    terms.activeSlugs(terms.TermType.TAG),
  ]);
  const unknownTerms = [
    ...categorySlugs.filter((s) => !activeCategories.includes(s)),
    ...tagSlugs.filter((s) => !activeTags.includes(s)),
  ];
  if (unknownTerms.length > 0) {
    throw new Error(`Unknown or hidden terms: ${unknownTerms.join(', ')}`);
  }

  const [published] = await db()
    .update(template)
    .set({ status: 'published', publishedAt: new Date() })
    .where(eq(template.id, id))
    .returning();
  await appendRevision(published, userId, comment?.trim() || 'Published');
  return published;
}

export async function unpublish(id: string) {
  const [row] = await db()
    .update(template)
    .set({ status: 'draft' })
    .where(eq(template.id, id))
    .returning();
  return row;
}

export async function listRevisions(templateId: string) {
  return db()
    .select({
      id: templateRevision.id,
      comment: templateRevision.comment,
      createdBy: templateRevision.createdBy,
      createdAt: templateRevision.createdAt,
    })
    .from(templateRevision)
    .where(eq(templateRevision.templateId, templateId))
    .orderBy(desc(templateRevision.createdAt))
    .limit(50);
}

export async function rollback(
  userId: string,
  templateId: string,
  revisionId: string
) {
  const [revision] = await db()
    .select()
    .from(templateRevision)
    .where(
      and(
        eq(templateRevision.id, revisionId),
        eq(templateRevision.templateId, templateId)
      )
    )
    .limit(1);
  if (!revision) throw new Error('Revision not found');

  const config = parseJson<Record<string, unknown> | null>(
    revision.config,
    null
  );
  if (!config) throw new Error('Revision config is corrupted');

  const updateData: Record<string, unknown> = {};
  for (const field of SNAPSHOT_FIELDS) {
    if (field in config) updateData[field] = config[field];
  }
  // Rollback restores content only; identity & lifecycle stay untouched.
  delete updateData.slug;
  delete updateData.status;

  const [row] = await db()
    .update(template)
    .set(updateData)
    .where(eq(template.id, templateId))
    .returning();
  await appendRevision(
    row,
    userId,
    `Rollback to ${revision.createdAt.toISOString()}`
  );
  return row;
}

/** Recalculate usageCount from successful template generations. */
export async function recalculateUsageCount(templateId: string) {
  const [result] = await db()
    .select({ count: count() })
    .from(aiTask)
    .where(
      and(
        eq(aiTask.templateId, templateId),
        eq(aiTask.scene, 'template_generation'),
        eq(aiTask.status, 'success'),
        isNull(aiTask.deletedAt)
      )
    );
  const [row] = await db()
    .update(template)
    .set({ usageCount: result.count })
    .where(eq(template.id, templateId))
    .returning();
  return row;
}
