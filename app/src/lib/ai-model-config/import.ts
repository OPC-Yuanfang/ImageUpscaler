// OpenAPI → ModelDescriptor import mappers, shared by the fal and kie
// importer flows in the admin spec editor (doc §3, §6.1). Pure and
// client-safe: the admin API route fetches the source document, these
// functions turn it into a DRAFT descriptor that must be reviewed before
// save. They deliberately do not talk to any provider.

import type { PageOverlay } from './page-overlay';
import {
  descriptorFieldSchema,
  type DescriptorField,
  type ModelDescriptor,
  type UiProfile,
} from './schema';

export interface ImportedDraft {
  descriptor: ModelDescriptor;
  warnings: string[];
}

// ─── media detection (shared with the config field renderers) ───────────────

const MEDIA_KIND_PATTERNS: Array<[RegExp, 'image' | 'video' | 'audio']> = [
  [/image_url/i, 'image'],
  [/video_url/i, 'video'],
  [/audio_url/i, 'audio'],
];

/** "reference_video_urls" → video + multiple; null when not a media field. */
export function detectMediaFromPointer(
  pointer: string
): { kind: 'image' | 'video' | 'audio'; multiple: boolean } | null {
  for (const [pattern, kind] of MEDIA_KIND_PATTERNS) {
    if (pattern.test(pointer)) {
      return { kind, multiple: /urls\b/i.test(pointer) };
    }
  }
  return null;
}

// ─── shared property → field mapping (doc §3) ───────────────────────────────

const UI_PROFILE_BY_CAPABILITY: Record<string, UiProfile> = {
  text2image: 'text_to_image',
  image_edit: 'image_edit_single',
  text2video: 'text_to_video',
  image2video: 'image_to_video',
  reference2video: 'reference_images_to_video',
  motion_control: 'motion_control',
};

const ROLE_BY_POINTER: Record<string, string> = {
  '/prompt': 'prompt',
  '/negative_prompt': 'negativePrompt',
  '/image_url': 'startFrame',
  '/start_image_url': 'startFrame',
  '/first_frame_url': 'startFrame',
  '/end_image_url': 'endFrame',
  '/last_frame_url': 'endFrame',
  '/image_urls': 'referenceImages',
  '/video_urls': 'referenceVideos',
  '/video_url': 'motionVideo',
  '/mask_url': 'mask',
  '/image_size': 'imageSize',
  '/duration': 'duration',
  '/aspect_ratio': 'aspectRatio',
  '/resolution': 'resolution',
  '/num_images': 'numImages',
  '/output_format': 'outputFormat',
  '/character_orientation': 'orientation',
  '/generate_audio': 'audioFlag',
  '/keep_original_sound': 'audioFlag',
};

const GROUP_BY_ROLE: Record<
  string,
  'inputs' | 'content' | 'output' | 'advanced'
> = {
  prompt: 'content',
  negativePrompt: 'advanced',
  startFrame: 'inputs',
  endFrame: 'inputs',
  referenceImages: 'inputs',
  referenceVideos: 'inputs',
  motionVideo: 'inputs',
  mask: 'inputs',
  imageSize: 'output',
  duration: 'output',
  aspectRatio: 'output',
  resolution: 'output',
  numImages: 'output',
  outputFormat: 'output',
  orientation: 'inputs',
  audioFlag: 'advanced',
};

const WIDGET_BY_ROLE: Record<string, string> = {
  prompt: 'prompt',
  negativePrompt: 'prompt',
  imageSize: 'imageSize',
  duration: 'duration',
  aspectRatio: 'aspectRatio',
  resolution: 'typedEnum',
  numImages: 'integer',
  outputFormat: 'typedEnum',
  orientation: 'typedEnum',
  audioFlag: 'boolean',
};

const MEDIA_ROLES = [
  'startFrame',
  'endFrame',
  'referenceImages',
  'referenceVideos',
  'motionVideo',
  'mask',
];

function widgetFor(field: {
  role: string;
  schema: Record<string, unknown>;
}): string {
  // Media roles must map to media widgets regardless of their JSON type —
  // referenceImages is type:array and would otherwise fall through to 'text'.
  if (MEDIA_ROLES.includes(field.role)) {
    return field.role === 'referenceImages' || field.role === 'referenceVideos'
      ? 'mediaList'
      : 'mediaSlot';
  }
  if (WIDGET_BY_ROLE[field.role]) return WIDGET_BY_ROLE[field.role];
  const type = field.schema.type;
  if (field.schema.enum) return 'typedEnum';
  if (type === 'string' && isMediaField(field.schema)) return 'mediaSlot';
  if (type === 'string') return 'text';
  if (type === 'integer') return 'integer';
  if (type === 'number') return 'number';
  if (type === 'boolean') return 'boolean';
  return 'text';
}

function isMediaField(schema: Record<string, unknown>): boolean {
  const desc = String(schema['description'] ?? '');
  return (
    desc.includes('.mp4') || desc.includes('.jpeg') || desc.includes('.png')
  );
}

/**
 * Convert one (already $ref-resolved) request-body property into a descriptor
 * field — the mapping core shared by both importers.
 * - null  → excluded (unsupported union schema); a warning is pushed
 * - ok:false → failed descriptor validation, dropped silently
 */
function mapPropertyToField(
  name: string,
  prop: Record<string, unknown>,
  warnings: string[]
): { ok: true; field: DescriptorField } | { ok: false } | null {
  // OpenAPI 3.1 nullable: anyOf [T, {type:'null'}] collapses to T + nullable
  // flag. Genuinely multi-type unions stay unsupported.
  if (Array.isArray(prop['anyOf'])) {
    const branches = prop['anyOf'] as Array<Record<string, unknown>>;
    const nonNull = branches.filter((b) => b?.['type'] !== 'null');
    if (
      branches.length > nonNull.length &&
      nonNull.length === 1 &&
      !nonNull[0]['anyOf'] &&
      !nonNull[0]['oneOf']
    ) {
      prop = { ...prop, ...nonNull[0], nullable: true };
      delete prop['anyOf'];
    }
  }
  const role = ROLE_BY_POINTER[`/${name}`] || 'generic';
  const schemaFrag: Record<string, unknown> = {};
  for (const key of [
    'type',
    'enum',
    'const',
    'default',
    'minimum',
    'maximum',
    'exclusiveMinimum',
    'exclusiveMaximum',
    'minLength',
    'maxLength',
    'minItems',
    'maxItems',
    'nullable',
    'properties',
    'items',
    'required',
  ]) {
    if (prop[key] !== undefined) schemaFrag[key] = prop[key];
  }
  if (prop['anyOf'] || prop['oneOf'] || prop['allOf']) {
    warnings.push(
      `/${name}: union schema not supported — excluded, review manually`
    );
    return null;
  }
  // Providers sometimes declare choices via `examples` instead of the standard
  // `enum` (e.g. fal minimax prompt_expansion_mode). Materialize string
  // examples as enum so the field renders as a select. Multiple examples
  // enumerate choices; a single example is just documentation (e.g. a sample
  // prompt) and must stay a free-text field.
  if (
    prop['enum'] === undefined &&
    prop['type'] === 'string' &&
    Array.isArray(prop['examples']) &&
    prop['examples'].length > 1 &&
    prop['examples'].every((v) => typeof v === 'string')
  ) {
    schemaFrag.enum = prop['examples'];
  }

  // Media detection by pointer substring — covers prefixed names like
  // reference_video_urls that exact-pointer role tables miss.
  const detected = detectMediaFromPointer(`/${name}`);
  const isMedia =
    !!detected ||
    role.startsWith('reference') ||
    ['startFrame', 'endFrame', 'motionVideo', 'mask'].includes(role) ||
    (role === 'generic' &&
      isMediaField(prop) &&
      typeof prop['type'] === 'string' &&
      String(prop['type']) === 'string');
  const media = isMedia
    ? {
        kind:
          detected?.kind ||
          ((['motionVideo', 'referenceVideos'].includes(role)
            ? 'video'
            : 'image') as 'image' | 'video' | 'audio'),
        multiple:
          detected?.multiple ||
          role === 'referenceImages' ||
          role === 'referenceVideos',
        accept: [],
      }
    : undefined;

  const parsed = descriptorFieldSchema.safeParse({
    pointer: `/${name}`,
    labelKey: name,
    role,
    // Media fields always cluster in the inputs group — an unmapped upload
    // slot (e.g. middle_image_url) must not land in Advanced next to the
    // mapped start/end frames.
    group: GROUP_BY_ROLE[role] || (isMedia ? 'inputs' : 'advanced'),
    // Media widgets follow the media constraint, not the JSON type —
    // unmapped-but-detected fields like reference_image_urls are type:array
    // and would otherwise fall through to 'text'.
    widget: isMedia
      ? media!.multiple
        ? 'mediaList'
        : 'mediaSlot'
      : widgetFor({ role, schema: schemaFrag }),
    allowedSources: isMedia ? ['fixed', 'user'] : ['fixed'],
    schema: schemaFrag,
    ...(media ? { media } : {}),
  });
  if (!parsed.success) return { ok: false };
  return { ok: true, field: parsed.data };
}

type MappedField = { ok: true; field: DescriptorField };

function supportedFields(
  mapped: ({ ok: true; field: DescriptorField } | { ok: false } | null)[]
): MappedField[] {
  return mapped.filter((m): m is MappedField => m?.ok === true);
}

// ─── fal importer (doc §3, §6.1) ─────────────────────────────────────────────

/**
 * Parse a fal queue openapi.json (schema base, optionally enriched by the
 * model page overlay) into a draft descriptor.
 */
export function importFromOpenApi(
  openapi: Record<string, unknown>,
  endpointId: string,
  capability: string,
  overlay: PageOverlay | null = null
): ImportedDraft {
  const warnings: string[] = [];
  const paths = openapi.paths as Record<string, unknown> | undefined;
  if (!paths) throw new Error('not a fal queue openapi.json (no paths)');

  // Find the POST route (the queue submit path, e.g. /{model_id_or_url}/…).
  let requestBodySchema: Record<string, unknown> | null = null;
  for (const pathObj of Object.values(paths)) {
    const post = (pathObj as Record<string, unknown>)?.post as
      | Record<string, unknown>
      | undefined;
    const body = post?.requestBody as Record<string, unknown> | undefined;
    const content = body?.content as Record<string, unknown> | undefined;
    const appJson = content?.['application/json'] as
      | Record<string, unknown>
      | undefined;
    const schema = appJson?.schema as Record<string, unknown> | undefined;
    if (schema) {
      requestBodySchema = schema;
      break;
    }
  }
  if (!requestBodySchema) throw new Error('no POST request schema found');

  // Resolve $ref into components.
  function resolve(schema: Record<string, unknown>): Record<string, unknown> {
    const ref = schema['$ref'];
    if (typeof ref !== 'string') return schema;
    const name = ref.split('/').pop()!;
    const components = openapi.components as
      | Record<string, unknown>
      | undefined;
    const schemas = components?.schemas as
      | Record<string, Record<string, unknown>>
      | undefined;
    return schemas?.[name] ?? schema;
  }

  const inputSchema = resolve(requestBodySchema);
  const properties = (inputSchema.properties ?? {}) as Record<
    string,
    Record<string, unknown>
  >;
  const required = Array.isArray(inputSchema.required)
    ? (inputSchema.required as string[])
    : [];

  // Field order per x-fal-order-properties when present (doc §3.2.4).
  const order = Array.isArray(inputSchema['x-fal-order-properties'])
    ? (inputSchema['x-fal-order-properties'] as string[])
    : Object.keys(properties);

  const mapped = order
    .filter((name) => properties[name])
    .map((name) =>
      mapPropertyToField(name, resolve(properties[name]), warnings)
    );
  const supported = supportedFields(mapped);

  // Merge fal's UI overlay: important flags drive main/More placement, and
  // the page enums/defaults fill gaps the queue openapi leaves (aspect_ratio
  // choices, image_size presets). Fields the base import excluded as complex
  // unions are rescued when the page declares a plain enum for them.
  if (overlay) {
    for (const field of supported) {
      const name = field.field.pointer.slice(1);
      const ov = overlay.fields[name];
      if (!ov) continue;
      if (ov.important) field.field.important = true;
      if (!field.field.schema.enum && ov.enum)
        field.field.schema.enum = ov.enum;
      if (
        field.field.schema.default === undefined &&
        ov.default !== undefined &&
        (typeof ov.default === 'string' ||
          typeof ov.default === 'number' ||
          typeof ov.default === 'boolean' ||
          ov.default === null)
      ) {
        field.field.schema.default = ov.default;
      }
    }
    for (const [name, ov] of Object.entries(overlay.fields)) {
      if (!ov.enum || ov.enum.length === 0) continue;
      if (supported.some((f) => f.field.pointer === `/${name}`)) continue;
      if (!(name in properties)) continue;
      // Rescue: excluded-by-union field with a page enum becomes a select.
      const rescued = descriptorFieldSchema.safeParse({
        pointer: `/${name}`,
        labelKey: name,
        role: ROLE_BY_POINTER[`/${name}`] || 'generic',
        group:
          GROUP_BY_ROLE[ROLE_BY_POINTER[`/${name}`] || 'generic'] || 'advanced',
        widget: 'typedEnum',
        allowedSources: ['fixed'],
        schema: {
          type: 'string',
          enum: ov.enum,
          ...(ov.default !== undefined ? { default: ov.default } : {}),
        },
        important: ov.important === true,
      });
      if (rescued.success) {
        supported.push({ ok: true, field: rescued.data });
        warnings.push(
          `/${name}: rescued from union via page enum — review widget`
        );
      }
    }
  }
  const descriptor: ModelDescriptor = {
    version: 1,
    endpointId,
    revision: `imported-${Date.now()}`,
    fetchedAt: new Date().toISOString(),
    sourceUrl: `https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=${endpointId}`,
    capability,
    uiProfile:
      UI_PROFILE_BY_CAPABILITY[capability] ||
      warnings.push(`capability "${capability}" has no default uiProfile`) ||
      'text_to_image',
    inputSchema: {
      required,
      properties,
    } as unknown as ModelDescriptor['inputSchema'],
    outputSchema: {},
    fields: supported.map((f) => f.field),
    semanticRules: [],
    result: { kind: 'video', pointer: '/video' },
  };

  if (supported.length === 0) {
    warnings.push(
      'no supported fields imported — the model stays unconfigurable'
    );
  }
  return { descriptor, warnings };
}

// ─── kie importer ────────────────────────────────────────────────────────────

function resolveKieRef(
  spec: Record<string, unknown>,
  schema: Record<string, unknown>
): Record<string, unknown> {
  const ref = schema['$ref'];
  if (typeof ref !== 'string') return schema;
  const name = ref.split('/').pop()!;
  const components = spec['components'] as Record<string, unknown> | undefined;
  const schemas = components?.['schemas'] as
    | Record<string, Record<string, unknown>>
    | undefined;
  return schemas?.[name] ?? schema;
}

/**
 * Parse a kie model doc page's embedded jobs/createTask openapi spec into a
 * draft descriptor. The page spec carries the exact model id enum (top-level
 * `model`) and the per-model `input` properties.
 */
export function importFromKieSpec({
  spec,
  modelId,
  capability,
  pageUrl,
}: {
  spec: Record<string, unknown>;
  modelId: string;
  capability: string;
  pageUrl: string;
}): ImportedDraft {
  const warnings: string[] = [`imported from ${pageUrl}`];
  const paths = spec['paths'] as Record<string, any> | undefined;
  const schema = paths?.['/api/v1/jobs/createTask']?.post?.requestBody
    ?.content?.['application/json']?.schema as
    | Record<string, unknown>
    | undefined;
  if (!schema) {
    throw new Error('doc page has no jobs/createTask request schema');
  }

  const topProps = (schema['properties'] ?? {}) as Record<
    string,
    Record<string, unknown>
  >;
  const inputSchema = resolveKieRef(spec, topProps['input'] ?? {});
  const properties = (inputSchema['properties'] ?? {}) as Record<
    string,
    Record<string, unknown>
  >;
  const required = Array.isArray(inputSchema['required'])
    ? (inputSchema['required'] as string[])
    : [];

  // The doc's model enum is authoritative — correct a mistyped id when
  // unambiguous, warn when multiple values are possible.
  let endpointId = modelId;
  const modelEnum: string[] = Array.isArray(topProps['model']?.['enum'])
    ? (topProps['model']['enum'] as unknown[]).map(String)
    : [];
  if (modelEnum.length > 0 && !modelEnum.includes(modelId)) {
    if (modelEnum.length === 1) {
      endpointId = modelEnum[0];
      warnings.push(`model id corrected to "${endpointId}"`);
    } else {
      warnings.push(
        `model id "${modelId}" is not one of [${modelEnum.join(', ')}] — pick the exact id`
      );
    }
  }

  const mapped = Object.keys(properties)
    .filter((name) => properties[name])
    .map((name) =>
      mapPropertyToField(name, resolveKieRef(spec, properties[name]), warnings)
    );
  const supported = supportedFields(mapped);

  // kie often exposes a tier/volume selector as input.model — keep it as an
  // advanced enum but flag it, since the tier changes pricing.
  if (properties['model']) {
    warnings.push(
      '/model: selects the provider tier — affects pricing, review the default'
    );
  }

  const descriptor: ModelDescriptor = {
    version: 1,
    endpointId,
    revision: `imported-kie-${Date.now()}`,
    fetchedAt: new Date().toISOString(),
    sourceUrl: pageUrl,
    capability,
    uiProfile:
      UI_PROFILE_BY_CAPABILITY[capability] ||
      warnings.push(`capability "${capability}" has no default uiProfile`) ||
      'text_to_image',
    inputSchema: {
      required,
      properties,
    } as unknown as ModelDescriptor['inputSchema'],
    outputSchema: {},
    fields: supported.map((f) => f.field),
    semanticRules: [],
    // kie's unified jobs API returns results via recordInfo.resultJson.resultUrls
    result: {
      kind: capability.includes('image') ? 'images' : 'video',
      pointer: '/resultUrls',
    },
  };

  if (supported.length === 0) {
    warnings.push(
      'no supported fields imported — the model stays unconfigurable'
    );
  }
  return { descriptor, warnings };
}
