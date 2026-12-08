import { z } from 'zod';

import {
  singleModelConfigSchema,
  templateInputSpecSchema,
} from '@/lib/ai-model-config';

export const TEMPLATE_STATUSES = ['draft', 'published', 'archived'] as const;
export const PREVIEW_KINDS = ['concept', 'sample'] as const;
export const TERM_TYPES = ['template_category', 'template_tag'] as const;
export const TERM_STATUSES = ['active', 'hidden'] as const;
export const AI_MODEL_PROVIDERS = ['fal', 'kie'] as const;
export const AI_MODEL_STATUSES = ['active', 'disabled', 'deprecated'] as const;
export const AI_MODEL_CAPABILITIES = [
  'text2image',
  'text2video',
  'image2video',
  'reference2video',
  'motion_control',
  'image_edit',
  'video_edit',
  'audio',
  'lipsync',
] as const;

const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// ─── template payload ────────────────────────────────────────────────────────

export const sampleSchema = z.object({
  type: z.enum(['image', 'video']),
  url: z.string().min(1),
  kind: z.enum(PREVIEW_KINDS).default('concept'),
  caption: z.string().optional(),
});

export const templatePayloadSchema = z.object({
  slug: z.string().min(1).max(191).regex(slugRegex),
  name: z.string().min(1).max(255),
  tagline: z.string().max(512).nullable().optional(),
  description: z.string().nullable().optional(),
  coverUrl: z.string().nullable().optional(),
  previewVideoUrl: z.string().nullable().optional(),
  previewPosterUrl: z.string().nullable().optional(),
  previewKind: z.enum(PREVIEW_KINDS).default('concept'),
  samples: z.array(sampleSchema).nullable().optional(),
  categorySlugs: z.array(z.string()).default([]),
  tagSlugs: z.array(z.string()).default([]),
  // Single-model contract (fal-model-components-research §6.3): stored in the
  // pipeline text column, exposed as modelConfig. No legacy format.
  modelConfig: singleModelConfigSchema,
  inputSpec: templateInputSpecSchema,
  creditCost: z.number().int().min(0).default(0),
  badge: z.string().max(50).nullable().optional(),
  sort: z.number().int().default(0),
  metadata: z.record(z.string(), z.unknown()).nullable().optional(),
});

export type TemplatePayload = z.infer<typeof templatePayloadSchema>;

// ─── term & ai model payloads ────────────────────────────────────────────────

export const templateTermPayloadSchema = z.object({
  slug: z.string().min(1).max(100).regex(slugRegex),
  type: z.enum(TERM_TYPES),
  label: z.string().min(1).max(255),
  description: z.string().max(512).nullable().optional(),
  status: z.enum(TERM_STATUSES).default('active'),
  sort: z.number().int().default(0),
});

export const aiModelPayloadSchema = z.object({
  id: z.string().min(1).max(191),
  provider: z.string().min(1).max(50),
  capability: z.string().min(1).max(50),
  displayName: z.string().min(1).max(255),
  status: z.enum(AI_MODEL_STATUSES).default('active'),
  notes: z.string().nullable().optional(),
  // Versioned model descriptor (JSON string). Models without a valid
  // descriptor are "pending configuration" and cannot back templates.
  spec: z.string().nullable().optional(),
});

// ─── helpers ─────────────────────────────────────────────────────────────────

export function zodErrorMessage(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return 'Invalid payload';
  const path = issue.path.join('.');
  return path ? `${path}: ${issue.message}` : issue.message;
}
