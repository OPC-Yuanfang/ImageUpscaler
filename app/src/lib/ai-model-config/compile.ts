import type {
  DescriptorField,
  JsonValue,
  ModelDescriptor,
  SingleModelConfig,
  TemplateInputSpec,
} from './schema';

// Shared error shape: every failure carries the field it belongs to so the UI
// can render it inline and the server can return it verbatim.

export interface ConfigIssue {
  /** Provider field pointer ("/image_url") or "config" / "input:<id>". */
  path: string;
  message: string;
}

type Ok<T> = { ok: true; value: T };
type Err = { ok: false; issues: ConfigIssue[] };
export type Result<T> = Ok<T> | Err;

function err(path: string, message: string): Err {
  return { ok: false, issues: [{ path, message }] };
}

// ─── JSON Pointer helpers ────────────────────────────────────────────────────

export function getAtPointer(obj: JsonValue, pointer: string): JsonValue {
  const parts = pointer.split('/').filter(Boolean);
  let cur: JsonValue = obj;
  for (const part of parts) {
    if (cur === null || typeof cur !== 'object')
      return undefined as unknown as JsonValue;
    cur = ((cur as Record<string, JsonValue>)[part] ??
      undefined) as unknown as JsonValue;
  }
  return cur;
}

// ─── JSON-Schema fragment validation (imported subset) ──────────────────────
// The descriptor keeps the official schema fragment per field; this validates
// a candidate value against it. Unsupported constructs fail closed.

export function validateAgainstSchema(
  field: DescriptorField,
  value: JsonValue
): string | null {
  const s = field.schema;
  if (s.nullable === true && value === null) return null;

  const type = s.type;
  const types = Array.isArray(type) ? type : type ? [type] : [];

  if (types.length > 0) {
    const matches = types.some((t) => {
      switch (t) {
        case 'string':
          return typeof value === 'string';
        case 'number':
          return typeof value === 'number' && Number.isFinite(value);
        case 'integer':
          return typeof value === 'number' && Number.isInteger(value);
        case 'boolean':
          return typeof value === 'boolean';
        case 'array':
          return Array.isArray(value);
        case 'object':
          return (
            value !== null && typeof value === 'object' && !Array.isArray(value)
          );
        default:
          return false;
      }
    });
    if (!matches) {
      return `expected ${types.join(' | ')}, got ${typeof value}`;
    }
  }

  if (s.enum !== undefined) {
    if (!Array.isArray(s.enum)) return 'invalid schema enum';
    const hit = s.enum.some((v) => JSON.stringify(v) === JSON.stringify(value));
    if (!hit) return `"${JSON.stringify(value)}" is not an allowed value`;
  }
  if (
    s.const !== undefined &&
    JSON.stringify(s.const) !== JSON.stringify(value)
  ) {
    return `must be ${JSON.stringify(s.const)}`;
  }
  if (typeof value === 'number') {
    if (typeof s.minimum === 'number' && value < s.minimum)
      return `minimum is ${s.minimum}`;
    if (typeof s.maximum === 'number' && value > s.maximum)
      return `maximum is ${s.maximum}`;
    if (typeof s.exclusiveMinimum === 'number' && value <= s.exclusiveMinimum)
      return `must be > ${s.exclusiveMinimum}`;
    if (typeof s.exclusiveMaximum === 'number' && value >= s.exclusiveMaximum)
      return `must be < ${s.exclusiveMaximum}`;
  }
  if (typeof value === 'string') {
    if (typeof s.minLength === 'number' && value.length < s.minLength)
      return `minimum length is ${s.minLength}`;
    if (typeof s.maxLength === 'number' && value.length > s.maxLength)
      return `maximum length is ${s.maxLength}`;
  }
  if (Array.isArray(value)) {
    if (typeof s.minItems === 'number' && value.length < s.minItems)
      return `at least ${s.minItems} item(s)`;
    if (typeof s.maxItems === 'number' && value.length > s.maxItems)
      return `at most ${s.maxItems} item(s)`;
  }
  return null;
}

// ─── user input resolution helpers ───────────────────────────────────────────

function findInput(
  inputSpec: TemplateInputSpec,
  inputId: string
): TemplateInputSpec['inputs'][number] | undefined {
  return inputSpec.inputs.find((i) => i.id === inputId);
}

export interface UserValue {
  url: string;
}

/** Resolve one InputValue against fixed values and user-provided values. */
function resolveValue(
  field: DescriptorField,
  iv: SingleModelConfig['input'][string],
  inputSpec: TemplateInputSpec,
  userValues: Record<string, UserValue>,
  path: string,
  issues: ConfigIssue[]
): JsonValue | undefined {
  switch (iv.source) {
    case 'fixed':
      return iv.value;
    case 'user': {
      const def = findInput(inputSpec, iv.inputId);
      if (!def) {
        issues.push({ path, message: `unknown user input "${iv.inputId}"` });
        return undefined;
      }
      const user = userValues[iv.inputId];
      if (user === undefined || user.url === '') {
        if (def.required) {
          issues.push({
            path: `input:${iv.inputId}`,
            message: 'required user input is missing',
          });
        }
        return undefined;
      }
      return user.url;
    }
    case 'array': {
      const items = (
        iv as { source: 'array'; items: SingleModelConfig['input'][string][] }
      ).items
        .map((item: SingleModelConfig['input'][string], idx: number) =>
          resolveValue(
            field,
            item,
            inputSpec,
            userValues,
            `${path}[${idx}]`,
            issues
          )
        )
        .filter((v: JsonValue | undefined): v is JsonValue => v !== undefined);
      return items;
    }
    case 'spread-user': {
      const def = findInput(inputSpec, iv.inputId);
      if (!def) {
        issues.push({ path, message: `unknown user input "${iv.inputId}"` });
        return undefined;
      }
      const user = userValues[iv.inputId];
      if (!user) {
        if (def.required) {
          issues.push({
            path: `input:${iv.inputId}`,
            message: 'required user input is missing',
          });
        }
        return undefined;
      }
      return [user.url];
    }
    case 'object': {
      const out: Record<string, JsonValue> = {};
      for (const [key, child] of Object.entries(iv.fields)) {
        const v = resolveValue(
          field,
          child,
          inputSpec,
          userValues,
          `${path}/${key}`,
          issues
        );
        if (v !== undefined) out[key] = v;
      }
      return Object.keys(out).length > 0 ? out : undefined;
    }
  }
}

// ─── static validation (doc §6.4 validateTemplateConfig) ────────────────────

export function validateTemplateConfig(
  descriptor: ModelDescriptor,
  config: SingleModelConfig,
  inputSpec: TemplateInputSpec
): Result<SingleModelConfig> {
  const issues: ConfigIssue[] = [];

  if (config.modelId !== descriptor.endpointId) {
    issues.push({
      path: 'config',
      message: `model "${config.modelId}" does not match descriptor "${descriptor.endpointId}"`,
    });
  }
  if (config.descriptorRevision !== descriptor.revision) {
    issues.push({
      path: 'config',
      message:
        'descriptor revision changed — review the config against the refreshed model description',
    });
  }

  // Duplicate / dangling user ids are a save-time error (doc §6.3).
  const inputIds = new Set<string>();
  for (const def of inputSpec.inputs) {
    if (inputIds.has(def.id)) {
      issues.push({ path: `input:${def.id}`, message: 'duplicate input id' });
    }
    inputIds.add(def.id);
  }
  const optionIds = new Set<string>();
  for (const opt of inputSpec.options) {
    if (optionIds.has(opt.id)) {
      issues.push({ path: `input:${opt.id}`, message: 'duplicate option id' });
    }
    optionIds.add(opt.id);
    const choiceIds = new Set<string>();
    for (const c of opt.choices) {
      if (choiceIds.has(c.id)) {
        issues.push({
          path: `input:${opt.id}`,
          message: `duplicate choice id "${c.id}"`,
        });
      }
      choiceIds.add(c.id);
    }
    if (opt.default && !choiceIds.has(opt.default)) {
      issues.push({
        path: `input:${opt.id}`,
        message: `default "${opt.default}" is not a choice`,
      });
    }
  }

  const fieldsByPointer = new Map(descriptor.fields.map((f) => [f.pointer, f]));
  const requiredPointers = new Set<string>();
  for (const field of descriptor.fields) {
    const requiredList = descriptor.inputSchema.required;
    if (
      Array.isArray(requiredList) &&
      requiredList.includes(field.pointer.slice(1))
    ) {
      requiredPointers.add(field.pointer);
    }
  }

  for (const [pointer, iv] of Object.entries(config.input)) {
    const field = fieldsByPointer.get(`/${pointer}`);
    if (!field) {
      issues.push({
        path: `/${pointer}`,
        message: 'field not declared in the model descriptor',
      });
      continue;
    }

    // Source whitelist per field.
    const checkSources = (iv: SingleModelConfig['input'][string]) => {
      const source =
        iv.source === 'fixed'
          ? 'fixed'
          : iv.source === 'user' || iv.source === 'spread-user'
            ? 'user'
            : null;
      if (source && !field.allowedSources.includes(source)) {
        issues.push({
          path: `/${pointer}`,
          message: `source "${source}" not allowed for this field (allowed: ${field.allowedSources.join(', ')})`,
        });
      }
      if (iv.source === 'array') iv.items.forEach(checkSources);
      if (iv.source === 'object')
        Object.values(iv.fields).forEach(checkSources);
    };
    checkSources(iv);

    // Media fields: check definition exists, type/cardinality compatibility.
    if (field.media) {
      const checkMediaBinding = (iv: SingleModelConfig['input'][string]) => {
        if (iv.source === 'user' || iv.source === 'spread-user') {
          const def = findInput(inputSpec, iv.inputId);
          if (!def) return;
          if (def.type !== field.media!.kind) {
            issues.push({
              path: `input:${iv.inputId}`,
              message: `expects ${field.media!.kind}, input "${def.id}" is ${def.type}`,
            });
          }
          if (
            field.media!.multiple &&
            iv.source === 'user' &&
            def.cardinality !== 'many'
          ) {
            issues.push({
              path: `input:${iv.inputId}`,
              message: `field accepts multiple items but input "${def.id}" is single — use spread`,
            });
          }
        }
        if (iv.source === 'array') iv.items.forEach(checkMediaBinding);
      };
      checkMediaBinding(iv);
    }

    // Fixed values must satisfy the schema fragment.
    const collectFixed = (iv: SingleModelConfig['input'][string]) => {
      if (iv.source === 'fixed') {
        const msg = validateAgainstSchema(field, iv.value);
        if (msg) issues.push({ path: `/${pointer}`, message: msg });
      }
      if (iv.source === 'array') iv.items.forEach(collectFixed);
      if (iv.source === 'object')
        Object.values(iv.fields).forEach(collectFixed);
    };
    collectFixed(iv);
  }

  // Required model fields must be present in the config. Conditional
  // requiredness (Kling prompt/multi_prompt) is not encoded in schema
  // `required` — semantic rules own those cases, so no special-casing here.
  for (const pointer of requiredPointers) {
    if (!(pointer.slice(1) in config.input)) {
      issues.push({
        path: pointer,
        message: 'required by the model but not configured',
      });
    }
  }

  // Every user input definition must be consumed by at least one binding
  // (doc §6.3: "未被消费的用户字段" is a save-time error).
  const consumed = new Set<string>();
  const walk = (iv: SingleModelConfig['input'][string]) => {
    if (iv.source === 'user' || iv.source === 'spread-user')
      consumed.add(iv.inputId);
    if (iv.source === 'array') iv.items.forEach(walk);
    if (iv.source === 'object') Object.values(iv.fields).forEach(walk);
  };
  Object.values(config.input).forEach(walk);
  for (const def of inputSpec.inputs) {
    if (!consumed.has(def.id)) {
      issues.push({
        path: `input:${def.id}`,
        message: 'user input is defined but not bound to any model field',
      });
    }
  }

  return issues.length > 0
    ? { ok: false, issues }
    : { ok: true, value: config };
}

// ─── request compilation (doc §6.4 compileModelInput) ────────────────────────

export interface CompileOptions {
  /**
   * Defaults materialization (doc §6.2): when true, schema-declared defaults
   * of configured fields are written into the request so provider default
   * drift can't change published behavior.
   */
  materializeDefaults?: boolean;
}

export function compileModelInput(
  descriptor: ModelDescriptor,
  config: SingleModelConfig,
  inputSpec: TemplateInputSpec,
  userValues: Record<string, UserValue>,
  options: CompileOptions = {}
): Result<Record<string, JsonValue>> {
  // Static checks first — compilation assumes a valid config.
  const staticCheck = validateTemplateConfig(descriptor, config, inputSpec);
  if (!staticCheck.ok) return staticCheck;

  const issues: ConfigIssue[] = [];
  const out: Record<string, JsonValue> = {};

  for (const [key, iv] of Object.entries(config.input)) {
    const field = descriptor.fields.find((f) => f.pointer === `/${key}`);
    if (!field) continue;
    const value = resolveValue(
      field,
      iv,
      inputSpec,
      userValues,
      `/${key}`,
      issues
    );
    if (value !== undefined) {
      out[key] = value;
    }
  }

  // Prompt optionality is per endpoint (doc §6.4): if the model requires a
  // prompt-family field (schema required) and none was configured/resolved,
  // fail. If prompt is configured it must resolve to a non-empty string.
  const requiredList = descriptor.inputSchema.required;
  if (Array.isArray(requiredList)) {
    for (const rawKey of requiredList) {
      const key = String(rawKey);
      const field = descriptor.fields.find((f) => f.pointer === `/${key}`);
      if (!field || field.role !== 'prompt') continue;
      const value = out[key];
      if (value === undefined) {
        issues.push({
          path: `/${key}`,
          message: 'required by the model but not configured',
        });
      } else if (typeof value === 'string' && value.trim() === '') {
        issues.push({ path: `/${key}`, message: 'prompt is empty' });
      }
    }
  }

  // Semantic rules — first batch: the whitelisted validators from §4/§9.
  for (const rule of descriptor.semanticRules) {
    const msg = runSemanticRule(rule.ruleId, rule.args, out, descriptor);
    if (msg) {
      const argsObj =
        rule.args && typeof rule.args === 'object' && !Array.isArray(rule.args)
          ? (rule.args as Record<string, JsonValue>)
          : {};
      const path = typeof argsObj.path === 'string' ? argsObj.path : 'config';
      issues.push({ path, message: msg });
    }
  }

  // Defaults materialization for configured fields (doc §6.2/§6.5.6):
  // only fields the operator configured get their declared default written
  // through; untouched optional fields stay omitted.
  if (options.materializeDefaults) {
    for (const [key] of Object.entries(config.input)) {
      if (key in out) continue;
      const field = descriptor.fields.find((f) => f.pointer === `/${key}`);
      const def = field?.schema.default;
      if (def !== undefined) out[key] = def as JsonValue;
    }
  }

  // Full input-schema validation on the compiled object (best effort on the
  // per-field fragments we retained; unknown top-level keys are rejected).
  const schemaProps = descriptor.inputSchema.properties;
  if (schemaProps && typeof schemaProps === 'object') {
    const propKeys = Object.keys(schemaProps as Record<string, unknown>);
    // Only enforce when the descriptor actually carries the property list —
    // an empty properties object means the importer kept fragments only.
    if (propKeys.length > 0) {
      for (const key of Object.keys(out)) {
        if (!(key in (schemaProps as Record<string, unknown>))) {
          issues.push({
            path: `/${key}`,
            message: 'not part of the model input schema',
          });
        }
      }
    }
  }

  return issues.length > 0 ? { ok: false, issues } : { ok: true, value: out };
}

// ─── semantic rule registry (whitelisted pure validators, doc §6.1) ─────────

function runSemanticRule(
  ruleId: string,
  args: JsonValue,
  input: Record<string, JsonValue>,
  descriptor: ModelDescriptor
): string | null {
  const a = (args ?? {}) as Record<string, JsonValue>;
  switch (ruleId) {
    case 'xor-fields': {
      // Exactly one of the listed fields must be present (Kling prompt vs
      // multi_prompt).
      const fields = Array.isArray(a.fields) ? (a.fields as string[]) : [];
      const present = fields.filter((f) => {
        const v = input[f];
        return v !== undefined && !(typeof v === 'string' && v.trim() === '');
      });
      if (present.length === 0)
        return `one of ${fields.join(' / ')} is required`;
      if (present.length > 1)
        return `${fields.join(' / ')} are mutually exclusive`;
      return null;
    }
    case 'conditional-max': {
      // e.g. motion control: orientation=image → maxDuration 10s, video → 30s.
      const by = String(a.by ?? '');
      const durationField = String(a.durationField ?? 'duration');
      const duration = input[durationField];
      if (typeof duration !== 'number') return null;
      const branch = String(a[String(input[by]) as keyof typeof a] ?? '');
      const max = Number(branch);
      if (!Number.isFinite(max)) return null;
      if (duration > max)
        return `${durationField} must be ≤ ${max}s for ${by}=${String(input[by])}`;
      return null;
    }
    case 'require-one-of-media': {
      // At least one of the media list fields must be non-empty.
      const fields = Array.isArray(a.fields) ? (a.fields as string[]) : [];
      const has = fields.some((f) => {
        const v = input[f];
        return Array.isArray(v) ? v.length > 0 : v !== undefined;
      });
      if (!has) return `at least one of ${fields.join(' / ')} is required`;
      return null;
    }
    default:
      // Unknown rule ids fail closed at compile time but are a descriptor
      // authoring problem; surface it.
      return `unknown semantic rule "${ruleId}" in descriptor ${descriptor.endpointId}`;
  }
}
