import { z } from 'zod';

// ─── JSON value primitives (doc §6.1) ───────────────────────────────────────

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

export const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(jsonValueSchema),
    z.record(z.string(), jsonValueSchema),
  ])
);

// ─── Model descriptor (ai_model.spec wire format, doc §6.1) ─────────────────

export const FIELD_ROLES = [
  'prompt',
  'negativePrompt',
  'startFrame',
  'endFrame',
  'referenceImages',
  'referenceVideos',
  'motionVideo',
  'mask',
  'imageSize',
  'duration',
  'aspectRatio',
  'resolution',
  'numImages',
  'outputFormat',
  'orientation',
  'audioFlag',
  'generic',
] as const;

export const FIELD_GROUPS = [
  'inputs',
  'content',
  'output',
  'advanced',
  'system',
] as const;

export const WIDGETS = [
  'prompt',
  'text',
  'typedEnum',
  'number',
  'integer',
  'boolean',
  'duration',
  'aspectRatio',
  'imageSize',
  'mediaSlot',
  'mediaList',
  'objectList',
  'subjectElements',
] as const;

export const UI_PROFILES = [
  'text_to_image',
  'image_edit_single',
  'image_edit_multi',
  'image_inpaint',
  'text_to_video',
  'image_to_video',
  'first_last_frame',
  'reference_images_to_video',
  'reference_videos_to_video',
  'motion_control',
] as const;

export type UiProfile = (typeof UI_PROFILES)[number];

const mediaConstraintSchema = z.object({
  kind: z.enum(['image', 'video', 'audio']),
  multiple: z.boolean(),
  accept: z.array(z.string()).default([]),
  maxBytes: z.number().int().positive().optional(),
  minSide: z.number().int().positive().optional(),
  minDurationSec: z.number().positive().optional(),
  maxDurationSec: z.number().positive().optional(),
});

export const descriptorFieldSchema = z.object({
  pointer: z
    .string()
    .min(1)
    .regex(/^\/[A-Za-z0-9_]+$/),
  labelKey: z.string().min(1),
  role: z.enum(FIELD_ROLES),
  group: z.enum(FIELD_GROUPS),
  widget: z.enum(WIDGETS),
  allowedSources: z.array(z.enum(['fixed', 'user'])).min(1),
  /** fal's own playground flag: main area (true) vs "More" (false). */
  important: z.boolean().default(false),
  // JSON Schema fragment retained verbatim for typed validation at compile
  // time: type/enum/const/default/minimum/maximum/nullable…
  schema: z.record(z.string(), jsonValueSchema).default({}),
  media: mediaConstraintSchema.optional(),
});

export const semanticRuleSchema = z.object({
  ruleId: z.string().min(1),
  args: jsonValueSchema,
  origin: z.enum(['provider-description', 'product']),
  sourceUrl: z.string().optional(),
});

export const modelDescriptorSchema = z.object({
  version: z.literal(1),
  endpointId: z.string().min(1),
  revision: z.string().min(1),
  fetchedAt: z.string().min(1),
  sourceUrl: z.string().min(1),
  capability: z.string().min(1),
  uiProfile: z.enum(UI_PROFILES),
  inputSchema: z.record(z.string(), jsonValueSchema).default({}),
  outputSchema: z.record(z.string(), jsonValueSchema).default({}),
  fields: z.array(descriptorFieldSchema).default([]),
  semanticRules: z.array(semanticRuleSchema).default([]),
  result: z.object({
    kind: z.enum(['images', 'video']),
    pointer: z.string().min(1),
  }),
});

export type DescriptorField = z.infer<typeof descriptorFieldSchema>;
export type ModelDescriptor = z.infer<typeof modelDescriptorSchema>;
export type MediaConstraint = z.infer<typeof mediaConstraintSchema>;

export function parseModelDescriptor(raw: unknown): ModelDescriptor | null {
  if (raw === null || raw === undefined) return null;
  let obj = raw;
  if (typeof raw === 'string') {
    if (!raw.trim()) return null;
    try {
      obj = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  const result = modelDescriptorSchema.safeParse(obj);
  return result.success ? result.data : null;
}

// ─── SingleModelConfig (template.modelConfig wire format, doc §6.3) ─────────

export const inputValueSchema: z.ZodType<InputValueWire> = z.lazy(() =>
  z.union([
    z.object({ source: z.literal('fixed'), value: jsonValueSchema }),
    z.object({ source: z.literal('user'), inputId: z.string().min(1) }),
    z.object({
      source: z.literal('array'),
      items: z.array(inputValueSchema),
    }),
    z.object({
      source: z.literal('object'),
      fields: z.record(z.string(), inputValueSchema),
    }),
    z.object({ source: z.literal('spread-user'), inputId: z.string().min(1) }),
  ])
);

export type InputValue = z.infer<typeof inputValueSchema>;

// Pre-declaration used only for the recursive zod annotation above.
type InputValueWire =
  | { source: 'fixed'; value: JsonValue }
  | { source: 'user'; inputId: string }
  | { source: 'array'; items: InputValueWire[] }
  | { source: 'object'; fields: Record<string, InputValueWire> }
  | { source: 'spread-user'; inputId: string };

export const singleModelConfigSchema = z.object({
  version: z.literal(1),
  mode: z.literal('single'),
  modelId: z.string().min(1),
  descriptorRevision: z.string().min(1),
  input: z.record(z.string(), inputValueSchema).default({}),
});

export type SingleModelConfig = z.infer<typeof singleModelConfigSchema>;

// ─── TemplateInputSpec (doc §6.3) ────────────────────────────────────────────

export const templateInputSpecSchema = z.object({
  version: z.literal(1),
  inputs: z
    .array(
      z
        .object({
          id: z
            .string()
            .min(1)
            .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
          type: z.enum(['image', 'video', 'audio']),
          cardinality: z.enum(['one', 'many']),
          label: z.string().min(1),
          required: z.boolean(),
          accept: z.array(z.string()).default([]),
          maxCount: z.number().int().min(1).max(10).default(1),
          minSide: z.number().int().positive().optional(),
          maxBytes: z.number().int().positive().optional(),
          minDurationSec: z.number().positive().optional(),
          maxDurationSec: z.number().positive().optional(),
          tips: z.array(z.string()).default([]),
        })
        .refine((i) => i.cardinality === 'many' || i.maxCount === 1, {
          message: 'one cardinality requires maxCount = 1',
        })
    )
    .default([]),
  options: z
    .array(
      z.object({
        id: z
          .string()
          .min(1)
          .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
        type: z.literal('enum'),
        default: z.string().optional(),
        choices: z
          .array(
            z.object({
              id: z.string().min(1),
              label: z.string().min(1),
              value: z.union([z.string(), z.number(), z.boolean()]),
              creditDelta: z.number().int(),
            })
          )
          .min(1),
      })
    )
    .default([]),
});

export type TemplateInputSpec = z.infer<typeof templateInputSpecSchema>;
export type TemplateInputDefinition = TemplateInputSpec['inputs'][number];
export type TemplateOption = TemplateInputSpec['options'][number];
