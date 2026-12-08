'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  Bug,
  History,
  RefreshCw,
  Save,
  UploadCloud,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

import { useRouter } from '@/core/i18n/navigation';
import {
  templatePayloadSchema,
  zodErrorMessage,
} from '@/modules/templates/validation';
import {
  parseModelDescriptor,
  singleModelConfigSchema,
  templateInputSpecSchema,
  validateTemplateConfig,
  type InputValue,
  type JsonValue,
  type ModelDescriptor,
  type SingleModelConfig,
  type TemplateInputSpec,
} from '@/lib/ai-model-config';
import { formatDateTime } from '@/lib/time';
import { ProfileForm } from '@/components/ai-model-config';
import { RequiredLabel } from '@/components/required-label';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

import { TemplateDebugDialog } from './editors/debug-dialog';
import { MediaInput } from './editors/media-input';
import {
  AdvancedToggle,
  ModeToggle,
  type SectionMode,
} from './editors/mode-toggle';
import {
  emptySamples,
  parseSamples,
  type SampleItem,
} from './editors/sample-types';
import { SamplesEditor } from './editors/samples-editor';

interface AiModelOption {
  id: string;
  displayName: string;
  capability: string;
  status: string;
  spec?: string | null;
}

interface TermOption {
  id: string;
  slug: string;
  label: string;
}

interface Revision {
  id: string;
  comment: string | null;
  createdBy: string | null;
  createdAt: string;
}

interface TemplateView {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  description: string | null;
  coverUrl: string | null;
  previewVideoUrl: string | null;
  previewPosterUrl: string | null;
  previewKind: string;
  samples: unknown[];
  categorySlugs: string[];
  tagSlugs: string[];
  inputSpec: Record<string, unknown>;
  pipeline: Record<string, unknown>;
  creditCost: number;
  badge: string | null;
  status: string;
  sort: number;
  usageCount: number;
  metadata: Record<string, unknown>;
}

// A config section is edited as structured state in visual mode; the raw JSON
// text only exists for the JSON fallback. Saving always resolves through the
// same parse functions so both modes produce identical payloads.
interface Section<T> {
  mode: SectionMode;
  value: T;
  json: string;
}

function visual<T>(value: T): Section<T> {
  return { mode: 'visual', value, json: '' };
}

function jsonFallback<T>(value: T, raw: unknown): Section<T> {
  return { mode: 'json', value, json: JSON.stringify(raw ?? null, null, 2) };
}

// ─── single-model config helpers (doc §6.3) ──────────────────────────────────

const emptySingleModelConfig: SingleModelConfig = {
  version: 1,
  mode: 'single',
  modelId: '',
  descriptorRevision: '',
  input: {},
};

function parseModelConfig(raw: unknown): SingleModelConfig | null {
  if (raw === null || raw === undefined) return emptySingleModelConfig;
  const result = singleModelConfigSchema.safeParse(raw);
  return result.success ? result.data : null;
}

/** Field values keyed by provider name for the profile form. */
function fieldValues(
  config: SingleModelConfig
): Record<string, JsonValue | undefined> {
  return Object.fromEntries(Object.entries(config.input));
}

/** Set one field value; undefined removes the entry ("use default"). */
function setFieldValue(
  config: SingleModelConfig,
  fieldName: string,
  value: JsonValue | undefined
): SingleModelConfig {
  const input: Record<string, InputValue> = { ...config.input };
  if (value === undefined) {
    delete input[fieldName];
  } else {
    input[fieldName] = { source: 'fixed', value };
  }
  return { ...config, input };
}

/** Remove a user-input binding from the config; null = field becomes empty. */
function removeInputBinding(
  iv: InputValue,
  inputId: string
): InputValue | null {
  if (iv.source === 'user' || iv.source === 'spread-user') {
    return iv.inputId === inputId ? null : iv;
  }
  if (iv.source === 'array') {
    const items = iv.items
      .map((i) => removeInputBinding(i, inputId))
      .filter((i): i is InputValue => i !== null);
    return { source: 'array', items };
  }
  if (iv.source === 'object') {
    const fields: Record<string, InputValue> = {};
    for (const [k, v] of Object.entries(iv.fields)) {
      const stripped = removeInputBinding(v, inputId);
      if (stripped !== null) fields[k] = stripped;
    }
    return { source: 'object', fields };
  }
  return iv;
}

/** 用户输入 summary: definitions are derived from modelConfig bindings. */
function UserInputsSummary({
  inputs,
  onRemove,
}: {
  inputs: TemplateInputSpec['inputs'];
  onRemove: (id: string) => void;
}) {
  const t = useTranslations('admin');
  if (inputs.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        {t('templates.user_input_none')}
      </p>
    );
  }
  return (
    <div className="space-y-2">
      {inputs.map((input) => (
        <div
          key={input.id}
          className="flex items-center justify-between rounded-lg border p-3"
        >
          <div>
            <div className="text-sm font-medium">{input.label}</div>
            <p className="text-muted-foreground text-xs">
              {t(`templates.user_input_kind_${input.type}`)} ·{' '}
              {input.required
                ? t('templates.required')
                : t('templates.user_input_optional')}
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="text-destructive size-7"
            onClick={() => onRemove(input.id)}
          >
            <X className="size-3.5" />
          </Button>
        </div>
      ))}
      <p className="text-muted-foreground text-xs">
        {t('templates.user_input_derived_hint')}
      </p>
    </div>
  );
}

const emptyForm = {
  slug: '',
  name: '',
  tagline: '',
  description: '',
  coverUrl: '',
  previewVideoUrl: '',
  previewPosterUrl: '',
  previewKind: 'concept',
  badge: '',
  creditCost: 0,
  sort: 0,
  metadata: '{}',
};

export default function TemplateEditorPage() {
  const t = useTranslations('admin');
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const isNew = id === 'new';

  const [form, setForm] = useState(emptyForm);
  const [status, setStatus] = useState('draft');
  const [usageCount, setUsageCount] = useState(0);
  const [categorySlugs, setCategorySlugs] = useState<string[]>([]);
  const [tagSlugs, setTagSlugs] = useState<string[]>([]);
  const [categories, setCategories] = useState<TermOption[]>([]);
  const [tags, setTags] = useState<TermOption[]>([]);
  const [revisions, setRevisions] = useState<Revision[]>([]);
  const [models, setModels] = useState<AiModelOption[]>([]);
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [debugOpen, setDebugOpen] = useState(false);
  const [rollbackRev, setRollbackRev] = useState<Revision | null>(null);

  const [samplesSec, setSamplesSec] = useState<Section<SampleItem[]>>(
    visual(emptySamples)
  );
  const [modelConfigSec, setModelConfigSec] = useState<
    Section<SingleModelConfig>
  >(
    visual({
      version: 1,
      mode: 'single',
      modelId: '',
      descriptorRevision: '',
      input: {},
    })
  );
  const [inputSpecSec, setInputSpecSec] = useState<Section<TemplateInputSpec>>(
    visual({ version: 1, inputs: [], options: [] })
  );

  useEffect(() => {
    fetch('/api/admin/template-terms?all=true&type=template_category')
      .then((r) => r.json())
      .then((res) => res.code === 0 && setCategories(res.data));
    fetch('/api/admin/template-terms?all=true&type=template_tag')
      .then((r) => r.json())
      .then((res) => res.code === 0 && setTags(res.data));
    fetch('/api/admin/ai-models?pageSize=100')
      .then((r) => r.json())
      .then((res) => res.code === 0 && setModels(res.data.items));
  }, []);

  const loadTemplate = useCallback(async () => {
    if (isNew) return;
    try {
      const res = await fetch(`/api/admin/templates/${id}`);
      const data = await res.json();
      if (data.code !== 0) {
        toast.error(data.message);
        return;
      }
      const tpl: TemplateView = data.data.template;
      setForm({
        slug: tpl.slug,
        name: tpl.name,
        tagline: tpl.tagline || '',
        description: tpl.description || '',
        coverUrl: tpl.coverUrl || '',
        previewVideoUrl: tpl.previewVideoUrl || '',
        previewPosterUrl: tpl.previewPosterUrl || '',
        previewKind: tpl.previewKind || 'concept',
        badge: tpl.badge || '',
        creditCost: tpl.creditCost ?? 0,
        sort: tpl.sort ?? 0,
        metadata: JSON.stringify(tpl.metadata ?? {}, null, 2),
      });
      setStatus(tpl.status);
      setUsageCount(tpl.usageCount ?? 0);
      setCategorySlugs(tpl.categorySlugs || []);
      setTagSlugs(tpl.tagSlugs || []);
      setRevisions(data.data.revisions || []);

      // Parse each section; data that fails the schema stays in JSON mode so
      // legacy rows remain editable instead of being silently dropped.
      const samples = parseSamples(tpl.samples);
      setSamplesSec(
        samples !== null
          ? visual(samples)
          : jsonFallback(emptySamples, tpl.samples)
      );
      const inputSpec = templateInputSpecSchema.safeParse(tpl.inputSpec);
      setInputSpecSec(
        inputSpec.success
          ? visual(inputSpec.data)
          : jsonFallback({ version: 1, inputs: [], options: [] }, tpl.inputSpec)
      );
      // modelConfig lives in the pipeline column under the new contract.
      const config = parseModelConfig(tpl.pipeline);
      setModelConfigSec(
        config !== null
          ? visual(config)
          : jsonFallback(emptySingleModelConfig, tpl.pipeline)
      );
    } catch {
      toast.error('Failed');
    } finally {
      setLoading(false);
    }
  }, [id, isNew]);

  useEffect(() => {
    loadTemplate();
  }, [loadTemplate]);

  function switchMode<T>(
    section: Section<T>,
    to: SectionMode,
    apply: (next: Section<T>) => void,
    parse: (raw: unknown) => T | null,
    serialize: (value: T) => string
  ) {
    if (to === section.mode) return;
    if (to === 'json') {
      apply({
        mode: 'json',
        value: section.value,
        json: serialize(section.value),
      });
      return;
    }
    let parsed: T | null = null;
    try {
      parsed = parse(JSON.parse(section.json));
    } catch {
      parsed = null;
    }
    if (parsed === null) {
      toast.error(t('templates.json_invalid'));
      return;
    }
    apply({ mode: 'visual', value: parsed, json: '' });
  }

  /** Resolve a section's current value; null when JSON mode holds bad JSON. */
  function resolveSection<T>(
    section: Section<T>,
    parse: (raw: unknown) => T | null
  ): T | null {
    if (section.mode === 'visual') return section.value;
    try {
      return parse(JSON.parse(section.json));
    } catch {
      return null;
    }
  }

  // ─── simplified config sections (doc §5.0) ───────────────────────────────────
  // JSON mode holds the wire format (inputSpec / pipeline), visual mode holds
  // the plain editor state; both serialize to the same payload.

  function switchModelConfigMode(to: SectionMode) {
    if (to === modelConfigSec.mode) return;
    if (to === 'json') {
      setModelConfigSec({
        mode: 'json',
        value: modelConfigSec.value,
        json: JSON.stringify(modelConfigSec.value, null, 2),
      });
      return;
    }
    let state: SingleModelConfig | null = null;
    try {
      const parsed = singleModelConfigSchema.safeParse(
        JSON.parse(modelConfigSec.json)
      );
      state = parsed.success ? parsed.data : null;
    } catch {
      state = null;
    }
    if (state === null) {
      toast.error(t('templates.json_not_representable'));
      return;
    }
    setModelConfigSec({ mode: 'visual', value: state, json: '' });
  }

  function switchInputSpecMode(to: SectionMode) {
    if (to === inputSpecSec.mode) return;
    if (to === 'json') {
      setInputSpecSec({
        mode: 'json',
        value: inputSpecSec.value,
        json: JSON.stringify(inputSpecSec.value, null, 2),
      });
      return;
    }
    let state: TemplateInputSpec | null = null;
    try {
      const parsed = templateInputSpecSchema.safeParse(
        JSON.parse(inputSpecSec.json)
      );
      state = parsed.success ? parsed.data : null;
    } catch {
      state = null;
    }
    if (state === null) {
      toast.error(t('templates.json_not_representable'));
      return;
    }
    setInputSpecSec({ mode: 'visual', value: state, json: '' });
  }

  function selectedModel() {
    return models.find((m) => m.id === modelConfigSec.value.modelId);
  }

  /** Descriptor of the selected model, null while loading / unconfigured. */
  function selectedDescriptor(): ModelDescriptor | null {
    const model = selectedModel();
    if (!model) return null;
    return parseModelDescriptor(model.spec);
  }

  // ─── user-input projection from modelConfig bindings (doc §6.3) ─────────────
  // The input definitions shown in the 用户输入 card are derived, not separately
  // authored: media fields bound to source:"user" appear here automatically.

  function deriveUserInputs(config: SingleModelConfig): TemplateInputSpec {
    const descriptor = selectedDescriptor();
    const definitions: TemplateInputSpec['inputs'] = [];
    const consumed = new Set<string>();
    const walk = (iv: InputValue) => {
      if (iv.source === 'user' || iv.source === 'spread-user') {
        if (!consumed.has(iv.inputId)) {
          consumed.add(iv.inputId);
          const field = Object.entries(config.input).find(([, v]) =>
            containsInput(v, iv.inputId)
          );
          const descriptorField = descriptor?.fields.find(
            (f) => field && f.pointer === `/${field[0]}`
          );
          definitions.push({
            id: iv.inputId,
            type: descriptorField?.media?.kind || 'image',
            cardinality:
              iv.source === 'spread-user' || descriptorField?.media?.multiple
                ? 'many'
                : 'one',
            label:
              descriptorField && descriptorField.role === 'motionVideo'
                ? 'Reference video'
                : 'Your photo',
            required: true,
            accept:
              descriptorField?.media?.kind === 'video'
                ? ['video/mp4', 'video/webm']
                : ['image/jpeg', 'image/png'],
            maxCount: 1,
            tips: [],
          });
        }
      }
      if (iv.source === 'array') iv.items.forEach(walk);
      if (iv.source === 'object') Object.values(iv.fields).forEach(walk);
    };
    Object.values(config.input).forEach(walk);
    return { version: 1, inputs: definitions, options: [] };
  }

  function containsInput(iv: InputValue, inputId: string): boolean {
    if (iv.source === 'user' || iv.source === 'spread-user')
      return iv.inputId === inputId;
    if (iv.source === 'array')
      return iv.items.some((i) => containsInput(i, inputId));
    if (iv.source === 'object')
      return Object.values(iv.fields).some((i) => containsInput(i, inputId));
    return false;
  }

  /** Validate the current config for the save gate; shows a summary on fail. */
  function validateForSave(): {
    config: SingleModelConfig;
    inputSpec: TemplateInputSpec;
  } | null {
    const config = modelConfigSec.value;
    const descriptor = selectedDescriptor();
    if (!config.modelId) {
      toast.error(t('templates.model_required'));
      return null;
    }
    if (!descriptor) {
      toast.error(t('templates.descriptor_missing'));
      return null;
    }
    const inputSpec = deriveUserInputs(config);
    const result = validateTemplateConfig(descriptor, config, inputSpec);
    if (!result.ok) {
      toast.error(
        `${t('templates.config_invalid')}: ${result.issues
          .map((i) => `${i.path} — ${i.message}`)
          .join('; ')}`
      );
      return null;
    }
    return { config, inputSpec };
  }

  /**
   * Side-effect-free serialization of the current editor state. The debug
   * dialog uses this for display; the server does the real validation.
   */
  function buildPayloadDraft(): Record<string, unknown> | null {
    let metadata: unknown = null;
    try {
      if (form.metadata.trim()) metadata = JSON.parse(form.metadata);
    } catch {
      metadata = null;
    }
    const samples = resolveSection(samplesSec, parseSamples);
    if (samples === null) return null;
    return {
      slug: form.slug.trim(),
      name: form.name.trim(),
      tagline: form.tagline || null,
      description: form.description || null,
      coverUrl: form.coverUrl.trim() || null,
      previewVideoUrl: form.previewVideoUrl.trim() || null,
      previewPosterUrl: form.previewPosterUrl.trim() || null,
      previewKind: form.previewKind,
      samples,
      categorySlugs,
      tagSlugs,
      inputSpec: deriveUserInputs(modelConfigSec.value),
      modelConfig: modelConfigSec.value,
      creditCost: Number(form.creditCost) || 0,
      badge: form.badge.trim() || null,
      sort: Number(form.sort) || 0,
      metadata,
    };
  }

  function buildPayload(): Record<string, unknown> | null {
    const payload = buildPayloadDraft();
    if (payload === null) return null;
    const validated = validateForSave();
    if (!validated) return null;
    const parsed = templatePayloadSchema.safeParse(payload);
    if (!parsed.success) {
      toast.error(zodErrorMessage(parsed.error));
      return null;
    }
    return parsed.data;
  }

  async function handleSave() {
    const payload = buildPayload();
    if (!payload) return;
    setSaving(true);
    try {
      const res = isNew
        ? await fetch('/api/admin/templates', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
        : await fetch(`/api/admin/templates/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
      const data = await res.json();
      if (data.code === 0) {
        toast.success(t('templates.saved'));
        if (isNew) {
          router.replace(`/admin/templates/${data.data.id}`);
        } else {
          loadTemplate();
        }
      } else toast.error(data.message);
    } catch {
      toast.error('Failed');
    } finally {
      setSaving(false);
    }
  }

  async function handlePublish() {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/templates/${id}/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (data.code === 0) {
        toast.success(t('templates.published'));
        setPublishOpen(false);
        loadTemplate();
      } else toast.error(data.message);
    } catch {
      toast.error('Failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleUnpublish() {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/templates/${id}/publish`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (data.code === 0) {
        toast.success(t('templates.unpublished'));
        loadTemplate();
      } else toast.error(data.message);
    } catch {
      toast.error('Failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleRecalculate() {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/templates/${id}/recalculate`, {
        method: 'POST',
      });
      const data = await res.json();
      if (data.code === 0) {
        toast.success(
          `${t('templates.recalculated')}: ${data.data.usageCount}`
        );
        setUsageCount(data.data.usageCount);
      } else toast.error(data.message);
    } catch {
      toast.error('Failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleRollback() {
    if (!rollbackRev) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/templates/${id}/rollback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revisionId: rollbackRev.id }),
      });
      const data = await res.json();
      if (data.code === 0) {
        toast.success(t('templates.rolled_back'));
        setRollbackRev(null);
        loadTemplate();
      } else toast.error(data.message);
    } catch {
      toast.error('Failed');
    } finally {
      setBusy(false);
    }
  }

  function renderTermPicker(
    options: TermOption[],
    selected: string[],
    onChange: (next: string[]) => void
  ) {
    if (options.length === 0) {
      return (
        <p className="text-muted-foreground text-sm">
          {t('templates.no_terms_hint')}
        </p>
      );
    }
    return (
      <div className="flex flex-wrap gap-3">
        {options.map((option) => {
          const checked = selected.includes(option.slug);
          return (
            <label
              key={option.slug}
              className="flex items-center gap-1.5 text-sm"
            >
              <Checkbox
                checked={checked}
                onCheckedChange={(v) =>
                  onChange(
                    v
                      ? [...selected, option.slug]
                      : selected.filter((s) => s !== option.slug)
                  )
                }
              />
              {option.label}
            </label>
          );
        })}
      </div>
    );
  }

  if (loading) {
    return (
      <div className="text-muted-foreground p-6 text-sm">
        {t('templates.loading')}
      </div>
    );
  }

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => router.push('/admin/templates')}
          >
            <ArrowLeft className="size-4" />
          </Button>
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold">
              {isNew ? t('templates.new_title') : form.name}
              {!isNew && (
                <Badge
                  variant={status === 'published' ? 'default' : 'secondary'}
                >
                  {status}
                </Badge>
              )}
            </h1>
            {!isNew && (
              <p className="text-muted-foreground font-mono text-xs">
                {form.slug} · {t('templates.usage_col')} {usageCount}
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!isNew && status !== 'archived' && (
            <>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={handleRecalculate}
              >
                <RefreshCw className="size-4" />
                {t('templates.recalculate')}
              </Button>
              {status === 'published' ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={handleUnpublish}
                >
                  {t('templates.unpublish')}
                </Button>
              ) : (
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => setPublishOpen(true)}
                >
                  <UploadCloud className="size-4" />
                  {t('templates.publish')}
                </Button>
              )}
            </>
          )}
          <Button size="sm" disabled={saving} onClick={handleSave}>
            <Save className="size-4" />
            {saving ? t('templates.saving') : t('templates.save')}
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <Card>
          <CardHeader>
            <CardTitle>{t('templates.basics_section')}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="grid grid-cols-2 gap-4 [&>*]:min-w-0">
              <div className="space-y-2">
                <RequiredLabel>{t('templates.slug_field')}</RequiredLabel>
                <Input
                  value={form.slug}
                  onChange={(e) => setForm({ ...form, slug: e.target.value })}
                  placeholder="kung-fu-cat"
                />
              </div>
              <div className="space-y-2">
                <RequiredLabel>{t('templates.name_field')}</RequiredLabel>
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Kung Fu Cat"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label>{t('templates.tagline_field')}</Label>
              <Input
                value={form.tagline}
                onChange={(e) => setForm({ ...form, tagline: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>{t('templates.description_field')}</Label>
              <Textarea
                rows={3}
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
              />
            </div>
            <div className="grid grid-cols-3 gap-4">
              <div className="space-y-2">
                <RequiredLabel>
                  {t('templates.credit_cost_field')}
                </RequiredLabel>
                <Input
                  type="number"
                  min={0}
                  value={form.creditCost}
                  onChange={(e) =>
                    setForm({ ...form, creditCost: Number(e.target.value) })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>{t('templates.badge_field')}</Label>
                <Input
                  value={form.badge}
                  onChange={(e) => setForm({ ...form, badge: e.target.value })}
                  placeholder="trending"
                />
              </div>
              <div className="space-y-2">
                <Label>{t('templates.sort_field')}</Label>
                <Input
                  type="number"
                  value={form.sort}
                  onChange={(e) =>
                    setForm({ ...form, sort: Number(e.target.value) })
                  }
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label>{t('templates.categories_field')}</Label>
              {renderTermPicker(categories, categorySlugs, setCategorySlugs)}
            </div>
            <div className="space-y-2">
              <Label>{t('templates.tags_field')}</Label>
              {renderTermPicker(tags, tagSlugs, setTagSlugs)}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('templates.media_section')}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="space-y-2">
              <RequiredLabel>{t('templates.cover_url_field')}</RequiredLabel>
              <MediaInput
                kind="image"
                value={form.coverUrl}
                onChange={(url) => setForm({ ...form, coverUrl: url })}
              />
            </div>
            <div className="space-y-2">
              <Label>{t('templates.preview_video_field')}</Label>
              <MediaInput
                kind="video"
                value={form.previewVideoUrl}
                onChange={(url) => setForm({ ...form, previewVideoUrl: url })}
              />
            </div>
            <div className="grid grid-cols-2 gap-4 [&>*]:min-w-0">
              <div className="space-y-2">
                <Label>{t('templates.preview_poster_field')}</Label>
                <MediaInput
                  kind="image"
                  value={form.previewPosterUrl}
                  onChange={(url) =>
                    setForm({ ...form, previewPosterUrl: url })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>{t('templates.preview_kind_field')}</Label>
                <Select
                  value={form.previewKind}
                  onValueChange={(v) =>
                    setForm({ ...form, previewKind: v ?? form.previewKind })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="concept">
                      {t('templates.kind_concept')}
                    </SelectItem>
                    <SelectItem value="sample">
                      {t('templates.kind_sample')}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>{t('templates.samples_field')}</Label>
                <ModeToggle
                  value={samplesSec.mode}
                  onChange={(mode) =>
                    switchMode(
                      samplesSec,
                      mode,
                      setSamplesSec,
                      parseSamples,
                      (v) => JSON.stringify(v, null, 2)
                    )
                  }
                />
              </div>
              {samplesSec.mode === 'visual' ? (
                <SamplesEditor
                  value={samplesSec.value}
                  onChange={(next) =>
                    setSamplesSec({ ...samplesSec, value: next })
                  }
                />
              ) : (
                <Textarea
                  rows={6}
                  className="font-mono text-xs"
                  value={samplesSec.json}
                  onChange={(e) =>
                    setSamplesSec({ ...samplesSec, json: e.target.value })
                  }
                />
              )}
              <p className="text-muted-foreground text-xs">
                {t('templates.samples_hint')}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>{t('templates.config_section')}</CardTitle>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDebugOpen(true)}
            >
              <Bug className="size-3.5" />
              {t('templates.debug')}
            </Button>
          </CardHeader>
          <CardContent className="grid gap-6">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label>{t('templates.model_config_field')}</Label>
                <AdvancedToggle
                  mode={modelConfigSec.mode}
                  onSwitch={switchModelConfigMode}
                />
              </div>
              {(() => {
                if (modelConfigSec.mode === 'json') {
                  return (
                    <>
                      <Textarea
                        rows={14}
                        className="font-mono text-xs"
                        value={modelConfigSec.json}
                        onChange={(e) =>
                          setModelConfigSec({
                            ...modelConfigSec,
                            json: e.target.value,
                          })
                        }
                      />
                      <p className="text-muted-foreground text-xs">
                        {t('templates.pipeline_hint')}
                      </p>
                    </>
                  );
                }
                const config = modelConfigSec.value;
                const model = models.find((m) => m.id === config.modelId);
                const descriptor = selectedDescriptor();
                return (
                  <div className="space-y-3">
                    <div className="space-y-1">
                      <RequiredLabel>
                        {t('templates.model_field')}
                      </RequiredLabel>
                      <Select
                        value={config.modelId || '__none__'}
                        onValueChange={(v) => {
                          const modelId = v === '__none__' ? '' : (v ?? '');
                          const target = models.find((m) => m.id === modelId);
                          const revision =
                            parseModelDescriptor(target?.spec)?.revision || '';
                          setModelConfigSec({
                            ...modelConfigSec,
                            value: {
                              ...config,
                              modelId,
                              descriptorRevision: revision,
                              input: {},
                            },
                          });
                        }}
                      >
                        <SelectTrigger>
                          <SelectValue
                            placeholder={t('templates.model_placeholder')}
                          />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">
                            {t('templates.model_placeholder')}
                          </SelectItem>
                          {models.map((m) => {
                            const hasDescriptor =
                              parseModelDescriptor(m.spec) !== null;
                            return (
                              <SelectItem
                                key={m.id}
                                value={m.id}
                                disabled={m.status !== 'active'}
                              >
                                {m.displayName}
                                {m.status !== 'active' && ` (${m.status})`}
                                {!hasDescriptor &&
                                  ` · ${t('templates.descriptor_pending')}`}
                              </SelectItem>
                            );
                          })}
                        </SelectContent>
                      </Select>
                      {config.modelId && !descriptor && (
                        <p className="text-destructive text-xs">
                          {t('templates.descriptor_missing')}
                        </p>
                      )}
                    </div>
                    {config.modelId && descriptor && (
                      <ProfileForm
                        descriptor={descriptor}
                        values={fieldValues(config)}
                        onChange={(fieldName, value) =>
                          setModelConfigSec({
                            ...modelConfigSec,
                            value: setFieldValue(config, fieldName, value),
                          })
                        }
                      />
                    )}
                  </div>
                );
              })()}
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>{t('templates.user_input_field')}</Label>
                <span className="text-muted-foreground text-xs">
                  {t('templates.user_input_projected')}
                </span>
              </div>
              {inputSpecSec.mode === 'json' ? (
                <>
                  <Textarea
                    rows={8}
                    className="font-mono text-xs"
                    value={inputSpecSec.json}
                    onChange={(e) =>
                      setInputSpecSec({
                        ...inputSpecSec,
                        json: e.target.value,
                      })
                    }
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-muted-foreground h-7 px-2 text-xs"
                    onClick={() => switchInputSpecMode('visual')}
                  >
                    {t('templates.back_to_edit')}
                  </Button>
                </>
              ) : (
                <UserInputsSummary
                  inputs={deriveUserInputs(modelConfigSec.value).inputs}
                  onRemove={(id) => {
                    const config = modelConfigSec.value;
                    const next: Record<string, InputValue> = {};
                    for (const [k, v] of Object.entries(config.input)) {
                      const stripped = removeInputBinding(v, id);
                      if (stripped !== null) next[k] = stripped;
                    }
                    setModelConfigSec({
                      ...modelConfigSec,
                      value: { ...config, input: next },
                    });
                  }}
                />
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <History className="size-4" />
              {t('templates.revisions_section')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {revisions.length === 0 && (
              <p className="text-muted-foreground text-sm">
                {t('templates.revisions_empty')}
              </p>
            )}
            {revisions.map((rev) => (
              <div
                key={rev.id}
                className="flex items-center justify-between rounded-lg border p-2 text-sm"
              >
                <div>
                  <div>{rev.comment || '—'}</div>
                  <div className="text-muted-foreground text-xs">
                    {formatDateTime(rev.createdAt)}
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => setRollbackRev(rev)}
                >
                  {t('templates.rollback')}
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Dialog open={publishOpen} onOpenChange={setPublishOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('templates.publish_title')}</DialogTitle>
            <DialogDescription>{t('templates.publish_hint')}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPublishOpen(false)}>
              {t('templates.cancel')}
            </Button>
            <Button disabled={busy} onClick={handlePublish}>
              {t('templates.publish')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!rollbackRev}
        onOpenChange={(v) => !v && setRollbackRev(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('templates.rollback_title')}</DialogTitle>
            <DialogDescription>
              {t('templates.rollback_confirm', {
                comment: rollbackRev?.comment || '',
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRollbackRev(null)}>
              {t('templates.cancel')}
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={handleRollback}
            >
              {t('templates.rollback')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <TemplateDebugDialog
        open={debugOpen}
        onOpenChange={setDebugOpen}
        buildPayload={buildPayloadDraft}
        modelId={modelConfigSec.value.modelId}
      />
    </div>
  );
}
