'use client';

import { useEffect, useState } from 'react';
import {
  Bug,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  XCircle,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';

interface DebugResult {
  success: boolean;
  issues?: Array<{ path: string; message: string }>;
  requestUrl?: string;
  compiledInput?: unknown;
  submit?: Record<string, unknown> | null;
}

/** True when any model field is bound to a user input (needs a stand-in). */
function hasUserBindings(config: unknown): boolean {
  const walk = (iv: any): boolean => {
    if (!iv || typeof iv !== 'object') return false;
    if (iv.source === 'user' || iv.source === 'spread-user') return true;
    if (Array.isArray(iv.items)) return iv.items.some(walk);
    if (iv.fields) return Object.values(iv.fields).some(walk);
    return false;
  };
  const input = (config as any)?.input;
  return input ? Object.values(input).some(walk) : false;
}

interface OverviewSection {
  title: string;
  rows: Array<{ label: string; value: string }>;
}

/**
 * Debug dialog for the template editor (modeled on the settings test
 * dialog): shows everything configured for the template, then runs the
 * server-side validate + compile chain — optionally really submitting to
 * the fal queue. Dry run is the default; real submission costs credits.
 */
export function TemplateDebugDialog({
  open,
  onOpenChange,
  buildPayload,
  modelId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Current (possibly unsaved) editor state as an API payload, or null. */
  buildPayload: () => Record<string, unknown> | null;
  modelId: string;
}) {
  const t = useTranslations('admin');
  const [testImageUrl, setTestImageUrl] = useState('');
  const [sendReal, setSendReal] = useState(false);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<DebugResult | null>(null);

  useEffect(() => {
    if (!open) return;
    setTestImageUrl('');
    setSendReal(false);
    setResult(null);
    setRunning(false);
  }, [open]);

  function run() {
    const payload = buildPayload();
    if (!payload) return;
    setRunning(true);
    setResult(null);
    fetch('/api/admin/templates/debug', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload, testImageUrl, sendReal }),
    })
      .then((r) => r.json())
      .then((data) => {
        if (data.code !== 0) {
          toast.error(data.message || 'Debug failed');
          return;
        }
        setResult(data.data as DebugResult);
      })
      .catch(() => toast.error('Debug failed'))
      .finally(() => setRunning(false));
  }

  const overview: OverviewSection[] = open
    ? buildOverview(buildPayload, modelId, t)
    : [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-[calc(100vw-2rem)] overflow-y-auto sm:w-[40rem]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Bug className="size-4" />
            {t('templates.debug_title')}
          </DialogTitle>
          <DialogDescription>
            {t('templates.debug_description')}
          </DialogDescription>
        </DialogHeader>

        {/* ── 已配置内容总览 ── */}
        <div className="space-y-3">
          {overview.map((section) => (
            <div key={section.title} className="space-y-1">
              <div className="text-xs font-semibold">{section.title}</div>
              <dl className="space-y-1 rounded-lg border p-2.5 text-xs">
                {section.rows.length === 0 ? (
                  <p className="text-muted-foreground">—</p>
                ) : (
                  section.rows.map((row, i) => (
                    <div
                      key={`${row.label}-${i}`}
                      className="grid grid-cols-[9rem_1fr] gap-2"
                    >
                      <dt className="text-muted-foreground whitespace-nowrap">
                        {row.label}
                      </dt>
                      <dd className="min-w-0 font-mono break-all">
                        {row.value}
                      </dd>
                    </div>
                  ))
                )}
              </dl>
            </div>
          ))}
        </div>

        {/* ── 测试参数 ── */}
        <div className="space-y-3 border-t pt-3">
          {open &&
            (() => {
              const payload = buildPayload();
              const needsStandIn =
                !!payload && hasUserBindings((payload as any).modelConfig);
              if (!needsStandIn) return null;
              return (
                <div className="space-y-1.5">
                  <Label className="text-xs">
                    {t('templates.debug_test_image')}
                  </Label>
                  <Input
                    value={testImageUrl}
                    placeholder="https://example.com/test-cat.jpg"
                    onChange={(e) => setTestImageUrl(e.target.value)}
                  />
                  <p className="text-muted-foreground text-xs">
                    {t('templates.debug_test_image_hint')}
                  </p>
                </div>
              );
            })()}
          <div className="flex items-center justify-between rounded-lg border p-2.5">
            <div>
              <div className="text-sm">{t('templates.debug_send_real')}</div>
              <p className="text-destructive text-xs">
                {t('templates.debug_send_real_hint')}
              </p>
            </div>
            <Switch
              checked={sendReal}
              onCheckedChange={(v) => setSendReal(v === true)}
            />
          </div>
        </div>

        {/* ── 结果 ── */}
        {result && <DebugResultView result={result} />}

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('templates.cancel')}
          </Button>
          <Button onClick={run} disabled={running}>
            {running ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Bug className="size-4" />
            )}
            {running ? t('templates.debug_running') : t('templates.debug_run')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function buildOverview(
  buildPayload: () => Record<string, unknown> | null,
  modelId: string,
  t: ReturnType<typeof useTranslations>
): OverviewSection[] {
  const payload = buildPayload();
  if (!payload) return [];
  const config = (payload.modelConfig ?? {}) as Record<string, any>;
  const inputSpec = (payload.inputSpec ?? {}) as any;

  const basics: OverviewSection = {
    title: t('templates.debug_section_basics'),
    rows: [
      { label: 'slug', value: String(payload.slug ?? '') },
      { label: 'name', value: String(payload.name ?? '') },
      { label: 'creditCost', value: String(payload.creditCost ?? 0) },
      ...(payload.badge
        ? [{ label: 'badge', value: String(payload.badge) }]
        : []),
      {
        label: 'categories',
        value: ((payload.categorySlugs as string[]) || []).join(', ') || '—',
      },
      {
        label: 'tags',
        value: ((payload.tagSlugs as string[]) || []).join(', ') || '—',
      },
    ],
  };

  const media: OverviewSection = {
    title: t('templates.debug_section_media'),
    rows: [
      { label: 'cover', value: String(payload.coverUrl || '—') },
      { label: 'previewVideo', value: String(payload.previewVideoUrl || '—') },
      {
        label: 'previewPoster',
        value: String(payload.previewPosterUrl || '—'),
      },
      {
        label: 'samples',
        value: `${((payload.samples as unknown[]) || []).length}`,
      },
    ],
  };

  const modelRows: Array<{ label: string; value: string }> = [
    { label: 'modelId', value: config.modelId || '—' },
    { label: 'revision', value: config.descriptorRevision || '—' },
  ];
  for (const [key, iv] of Object.entries(
    (config.input ?? {}) as Record<string, any>
  )) {
    if (iv?.source === 'fixed') {
      modelRows.push({
        label: key,
        value:
          typeof iv.value === 'object'
            ? JSON.stringify(iv.value)
            : String(iv.value),
      });
    } else if (iv?.source === 'user' || iv?.source === 'spread-user') {
      modelRows.push({ label: key, value: `← user:${iv.inputId}` });
    } else if (iv?.source === 'array') {
      modelRows.push({
        label: key,
        value: `[${(iv.items as any[]).map((i) => (i.source === 'user' ? `user:${i.inputId}` : String(i.value))).join(', ')}]`,
      });
    } else {
      modelRows.push({ label: key, value: JSON.stringify(iv) });
    }
  }
  const model: OverviewSection = {
    title: t('templates.debug_section_model'),
    rows: modelRows,
  };

  const inputs: OverviewSection = {
    title: t('templates.debug_section_inputs'),
    rows: ((inputSpec.inputs as any[]) || []).map((i) => ({
      label: `${i.id} (${i.type}${i.cardinality === 'many' ? '×n' : ''})`,
      value: `${i.label}${i.required ? ' *' : ''}`,
    })),
  };

  return [basics, media, model, inputs].filter((s) => s.rows.length > 0);
}

function DebugResultView({ result }: { result: DebugResult }) {
  const t = useTranslations('admin');
  return (
    <div
      className={`space-y-2 rounded-lg border p-3 text-sm ${
        result.success
          ? 'border-emerald-500/30 bg-emerald-500/5'
          : 'border-destructive/30 bg-destructive/5'
      }`}
    >
      <div className="flex items-start gap-2 font-medium">
        {result.success ? (
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
        ) : (
          <XCircle className="text-destructive mt-0.5 size-4 shrink-0" />
        )}
        <span className={result.success ? '' : 'text-destructive'}>
          {result.success
            ? t('templates.debug_ok')
            : t('templates.debug_invalid')}
        </span>
      </div>

      {(result.issues?.length ?? 0) > 0 && (
        <ul className="space-y-1 text-xs">
          {result.issues!.map((issue, i) => (
            <li key={i} className="grid grid-cols-[auto_1fr] gap-2">
              <span className="text-destructive font-mono">{issue.path}</span>
              <span>{issue.message}</span>
            </li>
          ))}
        </ul>
      )}

      {result.requestUrl && (
        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2 text-xs">
          <span className="text-muted-foreground">Request URL:</span>
          <span className="min-w-0 font-mono break-all">
            {result.requestUrl}
          </span>
          <Button
            variant="ghost"
            size="icon"
            className="size-6"
            onClick={() => {
              navigator.clipboard.writeText(result.requestUrl!);
              toast.success(t('templates.debug_copied'));
            }}
          >
            <Copy className="size-3" />
          </Button>
        </div>
      )}

      {result.submit && (
        <dl className="space-y-1 text-xs">
          {Object.entries(result.submit)
            .filter(([k]) =>
              [
                'request_id',
                'status_url',
                'response_url',
                'cancel_url',
              ].includes(k)
            )
            .map(([k, v]) => (
              <div key={k} className="grid grid-cols-[auto_1fr] gap-2">
                <dt className="text-muted-foreground whitespace-nowrap">
                  {k}:
                </dt>
                <dd className="min-w-0 font-mono break-all">
                  {typeof v === 'string' && v.startsWith('http') ? (
                    <a
                      href={v}
                      target="_blank"
                      rel="noreferrer"
                      className="text-primary inline-flex items-center gap-1 underline underline-offset-2"
                    >
                      {v}
                      <ExternalLink className="inline size-3" />
                    </a>
                  ) : (
                    String(v)
                  )}
                </dd>
              </div>
            ))}
        </dl>
      )}

      {result.compiledInput !== undefined && (
        <details className="text-xs">
          <summary className="text-muted-foreground cursor-pointer">
            {t('templates.debug_compiled')}
          </summary>
          <pre className="bg-muted mt-1.5 max-h-64 overflow-auto rounded p-2 font-mono">
            {JSON.stringify(result.compiledInput, null, 2)}
          </pre>
        </details>
      )}
    </div>
  );
}
