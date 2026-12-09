'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ArrowRight,
  CircleAlert,
  Download,
  Eye,
  Info,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';

import {
  buildOutputFilename,
  createBatchZip,
  formatFileSize,
  getSampleById,
  MAX_BATCH_FILES,
  EXTRA_SAMPLES,
  SHOWCASE_SAMPLES,
  upscaleImageFile,
  UpscaleCancelledError,
  validateImageFile,
  AI_RECOMMENDED_MAX_EDGE,
  type ExecutionBackend,
  type OutputFormat,
  type ScaleMode,
  type UpscaleEngine,
  type UpscaleProgressDetail,
  type UpscaleStage,
} from '@/lib/upscaler';
import {
  BeforeAfterSlider,
  type CompareViewMode,
} from '@/components/upscaler/before-after-slider';
import { cn } from '@/lib/utils';

const VALIDATION_REASON: Record<string, string> = {
  unsupported_type: 'Unsupported file type',
  file_too_large: 'File exceeds the 20 MB limit',
  empty_file: 'File is empty',
};

interface SingleResult {
  url: string;
  beforeUrl: string;
  filename: string;
  format: OutputFormat;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  originalSize: number;
  outputSize: number;
  durationMs: number;
  backend: ExecutionBackend;
  capped: boolean;
  capReason?: 'max_edge' | 'max_pixels';
  alreadyTargetOrLarger: boolean;
}

interface BatchItem {
  id: string;
  file: File;
  previewUrl: string;
  originalWidth: number;
  originalHeight: number;
  status: 'pending' | 'processing' | 'done' | 'error';
  progress: number;
  error?: string;
  result?: {
    url: string;
    blob: Blob;
    filename: string;
    format: OutputFormat;
    width: number;
    height: number;
    outputSize: number;
    durationMs: number;
    backend: ExecutionBackend;
  };
}

async function measureImage(file: File): Promise<{ w: number; h: number }> {
  try {
    const bitmap = await createImageBitmap(file);
    const size = { w: bitmap.width, h: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return { w: 0, h: 0 };
  }
}

/**
 * Optional starting values for the workbench controls. Inner tool pages pass a
 * preset so the workbench opens pre-configured; the homepage passes nothing
 * and keeps the exact default behavior.
 */
export interface WorkbenchPreset {
  engine?: UpscaleEngine;
  scale?: ScaleMode;
  format?: OutputFormat;
  quality?: number;
  mode?: 'single' | 'batch';
  sampleId?: string;
}

export function UpscalerWorkbench({
  initialPreset,
}: {
  initialPreset?: WorkbenchPreset;
}) {
  const t = useTranslations('landing');

  // ---- shared settings ----
  const [engine, setEngine] = useState<UpscaleEngine>(
    initialPreset?.engine ?? 'ai'
  );
  const [scale, setScale] = useState<ScaleMode>(initialPreset?.scale ?? '2x');
  const [format, setFormat] = useState<OutputFormat>(
    initialPreset?.format ?? 'png'
  );
  const [quality, setQuality] = useState(initialPreset?.quality ?? 0.92);
  const [mode, setMode] = useState<'single' | 'batch'>(
    initialPreset?.mode ?? 'single'
  );
  const [viewMode, setViewMode] = useState<CompareViewMode>('split');

  // ---- single mode ----
  const [sampleId, setSampleId] = useState(
    initialPreset?.sampleId ?? SHOWCASE_SAMPLES[0].id
  );
  const [source, setSource] = useState<{
    file: File;
    previewUrl: string;
    width: number;
    height: number;
  } | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{
    stage: UpscaleStage;
    percent: number;
    detail?: UpscaleProgressDetail;
  } | null>(null);
  const [result, setResult] = useState<SingleResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ---- batch mode ----
  const [items, setItems] = useState<BatchItem[]>([]);
  const [batchRunning, setBatchRunning] = useState(false);
  const [previewItemId, setPreviewItemId] = useState<string | null>(null);
  const [zipping, setZipping] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const batchAbortRef = useRef<AbortController | null>(null);
  const batchInputRef = useRef<HTMLInputElement>(null);
  const [dropActive, setDropActive] = useState(false);

  // Safety net: revoke anything still registered when the workbench unmounts.
  const cleanupUrls = useRef<Array<() => void>>([]);
  useEffect(() => {
    const urls = cleanupUrls.current;
    return () => {
      urls.forEach((revoke) => revoke());
    };
  }, []);

  const runSingle = useCallback(
    async (file: File) => {
      if (running) return;
      const validation = validateImageFile(file);
      if (!validation.valid) {
        setError(
          t('workbench.error_invalid', {
            reason: VALIDATION_REASON[validation.errorCode ?? ''] ?? 'Invalid file',
          })
        );
        return;
      }

      setError(null);
      setRunning(true);
      setProgress({ stage: 'decoding', percent: 2 });
      const { w, h } = await measureImage(file);
      const previewUrl = URL.createObjectURL(file);
      setSource((prev) => {
        if (prev) URL.revokeObjectURL(prev.previewUrl);
        return { file, previewUrl, width: w, height: h };
      });
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const outcome = await upscaleImageFile(
          file,
          { engine, scale, format, quality },
          {
            signal: controller.signal,
            onProgress: (stage, percent, detail) =>
              setProgress({ stage, percent, detail }),
          }
        );
        const url = URL.createObjectURL(outcome.blob);
        setResult((prev) => {
          if (prev) URL.revokeObjectURL(prev.url);
          return {
            url,
            beforeUrl: previewUrl,
            filename: buildOutputFilename(file.name, scale, format),
            format: outcome.format,
            width: outcome.width,
            height: outcome.height,
            originalWidth: outcome.originalWidth,
            originalHeight: outcome.originalHeight,
            originalSize: outcome.originalSize,
            outputSize: outcome.outputSize,
            durationMs: outcome.durationMs,
            backend: outcome.backend,
            capped: outcome.capped,
            capReason: outcome.capReason,
            alreadyTargetOrLarger: outcome.alreadyTargetOrLarger,
          };
        });
      } catch (err) {
        if (err instanceof UpscaleCancelledError) {
          setError(null);
        } else {
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        setRunning(false);
        setProgress(null);
        abortRef.current = null;
      }
    },
    [engine, scale, format, quality, running, t]
  );

  const trySample = useCallback(
    async (id: string) => {
      const sample = getSampleById(id);
      if (!sample) return;
      try {
        const response = await fetch(sample.beforeSrc);
        const blob = await response.blob();
        await runSingle(
          new File([blob], `${sample.id}-before.jpg`, { type: 'image/jpeg' })
        );
      } catch {
        setError('Failed to load the sample image.');
      }
    },
    [runSingle]
  );

  const clearSingle = useCallback(() => {
    abortRef.current?.abort();
    setResult((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
    setSource((prev) => {
      if (prev) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
    setError(null);
    setProgress(null);
  }, []);

  // ---- paste support (single mode) ----
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (mode !== 'single' || running) return;
      const file = Array.from(e.clipboardData?.files ?? []).find((f) =>
        f.type.startsWith('image/')
      );
      if (file) void runSingle(file);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [mode, running, runSingle]);

  // ---- batch helpers ----
  const addBatchFiles = useCallback(
    async (files: File[]) => {
      setNotice(null);
      const accepted: BatchItem[] = [];
      let rejected = 0;
      for (const file of files) {
        if (items.length + accepted.length >= MAX_BATCH_FILES) {
          rejected += files.length - accepted.length;
          break;
        }
        const validation = validateImageFile(file);
        if (!validation.valid) {
          rejected++;
          continue;
        }
        const { w, h } = await measureImage(file);
        const previewUrl = URL.createObjectURL(file);
        accepted.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file,
          previewUrl,
          originalWidth: w,
          originalHeight: h,
          status: 'pending',
          progress: 0,
        });
      }
      if (accepted.length > 0) {
        setItems((prev) => [...prev, ...accepted]);
        setNotice(null);
      }
      if (rejected > 0) {
        setNotice(
          rejected > 0 && accepted.length === 0 && files.length === 1
            ? t('workbench.error_invalid', { reason: 'Unsupported or oversized file' })
            : t('workbench.error_too_many')
        );
      }
    },
    [items.length, t]
  );

  const removeBatchItem = useCallback((id: string) => {
    setItems((prev) => {
      const item = prev.find((it) => it.id === id);
      if (item) URL.revokeObjectURL(item.previewUrl);
      if (item?.result) URL.revokeObjectURL(item.result.url);
      return prev.filter((it) => it.id !== id);
    });
    setPreviewItemId((prev) => (prev === id ? null : prev));
  }, []);

  const runBatch = useCallback(async () => {
    if (batchRunning) return;
    setBatchRunning(true);
    setNotice(null);
    const controller = new AbortController();
    batchAbortRef.current = controller;

    const pending = items.filter((it) => it.status !== 'done');
    for (const item of pending) {
      if (controller.signal.aborted) break;
      setItems((prev) =>
        prev.map((it) =>
          it.id === item.id
            ? { ...it, status: 'processing' as const, progress: 2, error: undefined }
            : it
        )
      );
      try {
        const outcome = await upscaleImageFile(
          item.file,
          { engine, scale, format, quality },
          {
            signal: controller.signal,
            onProgress: (stage, percent) =>
              setItems((prev) =>
                prev.map((it) =>
                  it.id === item.id ? { ...it, progress: percent } : it
                )
              ),
          }
        );
        const url = URL.createObjectURL(outcome.blob);
        setItems((prev) =>
          prev.map((it) =>
            it.id === item.id
              ? {
                  ...it,
                  status: 'done' as const,
                  progress: 100,
                  result: {
                    url,
                    blob: outcome.blob,
                    filename: buildOutputFilename(item.file.name, scale, format),
                    format: outcome.format,
                    width: outcome.width,
                    height: outcome.height,
                    outputSize: outcome.outputSize,
                    durationMs: outcome.durationMs,
                    backend: outcome.backend,
                  },
                }
              : it
          )
        );
      } catch (err) {
        setItems((prev) =>
          prev.map((it) =>
            it.id === item.id
              ? {
                  ...it,
                  status: 'error' as const,
                  error:
                    err instanceof UpscaleCancelledError
                      ? undefined
                      : err instanceof Error
                        ? err.message
                        : String(err),
                }
              : it
          )
        );
        if (err instanceof UpscaleCancelledError) break;
      }
    }

    setBatchRunning(false);
    batchAbortRef.current = null;
  }, [batchRunning, engine, scale, format, quality, items]);

  const downloadZip = useCallback(async () => {
    const done = items.filter((it) => it.result);
    if (done.length === 0) return;
    setZipping(true);
    try {
      const zip = await createBatchZip(
        done.map((it) => ({
          filename: it.result!.filename,
          blob: it.result!.blob,
        }))
      );
      const url = URL.createObjectURL(zip);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'upscaled-images.zip';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } finally {
      setZipping(false);
    }
  }, [items]);

  const activeSample = useMemo(
    () => getSampleById(sampleId) ?? SHOWCASE_SAMPLES[0],
    [sampleId]
  );

  // Chip row: the homepage shows the 6 showcase samples unchanged; a tool page
  // whose preset sample is an extra one gets that chip in front for context.
  const chipSamples = useMemo(
    () =>
      EXTRA_SAMPLES.some((s) => s.id === sampleId)
        ? [getSampleById(sampleId)!, ...SHOWCASE_SAMPLES]
        : SHOWCASE_SAMPLES,
    [sampleId]
  );

  const previewItem = useMemo(
    () => items.find((it) => it.id === previewItemId && it.result) ?? null,
    [items, previewItemId]
  );

  const showUserCompare = result ?? (previewItem?.result
    ? {
        url: previewItem.result.url,
        beforeUrl: previewItem.previewUrl,
        filename: previewItem.result.filename,
        format: previewItem.result.format,
        width: previewItem.result.width,
        height: previewItem.result.height,
        originalWidth: previewItem.originalWidth,
        originalHeight: previewItem.originalHeight,
        originalSize: previewItem.file.size,
        outputSize: previewItem.result.outputSize,
        durationMs: previewItem.result.durationMs,
        backend: previewItem.result.backend,
        capped: false,
        alreadyTargetOrLarger: false,
      }
    : null);

  // The download must reflect the format that was actually generated, not the
  // currently selected one (which may not have been re-run yet).
  const resultFormatLabel =
    showUserCompare?.format === 'jpeg' ? 'JPG' : showUserCompare?.format?.toUpperCase();

  const stageLabel = useMemo(() => {
    if (!progress) return '';
    switch (progress.stage) {
      case 'loading_model':
        return t('workbench.stage_loading_model');
      case 'decoding':
        return t('workbench.stage_decoding');
      case 'upscaling':
        return progress.detail?.totalTiles
          ? t('workbench.stage_upscaling_tile', {
              index: progress.detail.tileIndex ?? 0,
              total: progress.detail.totalTiles,
            })
          : t('workbench.stage_upscaling');
      case 'resizing':
        return t('workbench.stage_resizing');
      case 'encoding':
        return t('workbench.stage_encoding');
      case 'done':
        return t('workbench.stage_done');
    }
  }, [progress, t]);

  const comparePanel = showUserCompare ? (
    <div className="space-y-4">
      <BeforeAfterSlider
        beforeSrc={showUserCompare.beforeUrl}
        afterSrc={showUserCompare.url}
        alt="Your original and upscaled result"
        beforeLabel={t('workbench.before_label')}
        afterLabel={t('workbench.after_label')}
        viewMode={viewMode}
      />

      {/* view mode toolbar */}
      <div className="flex items-center gap-2">
        {(
          [
            ['split', t('workbench.compare_split')],
            ['zoom2', t('workbench.compare_zoom2')],
            ['zoom4', t('workbench.compare_zoom4')],
        ] as Array<[CompareViewMode, string]>
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setViewMode(value)}
            className={cn(
              'rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
              viewMode === value
                ? 'bg-primary text-primary-foreground'
                : 'bg-secondary text-secondary-foreground hover:bg-accent'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {/* precise metrics */}
      <div className="text-muted-foreground rounded-lg border bg-card px-3 py-2 font-mono text-xs tabular-nums">
        {showUserCompare.originalWidth}×{showUserCompare.originalHeight} (
        {formatFileSize(showUserCompare.originalSize)}) → {showUserCompare.width}×
        {showUserCompare.height} ({formatFileSize(showUserCompare.outputSize)}) ·{' '}
        {(showUserCompare.durationMs / 1000).toFixed(2)}s ·{' '}
        {showUserCompare.backend.toUpperCase()}
      </div>

      {(showUserCompare.capped || showUserCompare.alreadyTargetOrLarger) && (
        <div className="text-muted-foreground flex items-start gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-xs">
          <Info className="text-primary mt-0.5 size-3.5 shrink-0" />
          {showUserCompare.capped
            ? showUserCompare.capReason === 'max_pixels'
              ? t('workbench.capped_pixels')
              : t('workbench.capped_edge')
            : t('workbench.already_target')}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <a
          href={showUserCompare.url}
          download={showUserCompare.filename}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold',
            'bg-primary text-primary-foreground hover:bg-primary/90'
          )}
        >
          <Download className="size-4" />
          {t('workbench.download', { format: resultFormatLabel })}
        </a>
        {result && source && (
          <button
            type="button"
            disabled={running}
            onClick={() => void runSingle(source.file)}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-accent disabled:opacity-50"
          >
            <RefreshCw className="size-4" />
            {t('workbench.rerun')}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            clearSingle();
            setPreviewItemId(null);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-accent"
        >
          <X className="size-4" />
          {t('workbench.clear')}
        </button>
      </div>
    </div>
  ) : (
    <div className="space-y-4">
      <BeforeAfterSlider
        beforeSrc={activeSample.beforeSrc}
        afterSrc={activeSample.afterSrc}
        alt={`${activeSample.id} sample — before and after 4× Real-ESRGAN upscale`}
        beforeLabel={t('workbench.before_label')}
        afterLabel={t('workbench.after_label')}
        viewMode="split"
      />
      <p className="text-muted-foreground text-center text-sm">
        {t('workbench.samples_title')}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {chipSamples.map((sample) => (
          <button
            key={sample.id}
            type="button"
            onClick={() => setSampleId(sample.id)}
            className={cn(
              'rounded-full px-3 py-1.5 text-xs font-medium transition-colors',
              sampleId === sample.id
                ? 'bg-primary text-primary-foreground'
                : 'bg-secondary text-secondary-foreground hover:bg-accent'
            )}
          >
            {sample.id.charAt(0).toUpperCase() + sample.id.slice(1)}
          </button>
        ))}
      </div>
      <div className="text-muted-foreground text-center font-mono text-xs tabular-nums">
        {t('workbench.sample_meta', {
          beforeW: activeSample.beforeWidth,
          beforeH: activeSample.beforeHeight,
          afterW: activeSample.afterWidth,
          afterH: activeSample.afterHeight,
        })}
      </div>
      <div className="flex justify-center">
        <button
          type="button"
          disabled={running}
          onClick={() => void trySample(activeSample.id)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          {t('workbench.try_sample')}
          <ArrowRight className="size-4" />
        </button>
      </div>
    </div>
  );

  return (
    <div id="workbench" className="scroll-mt-24">
      <div className="grid gap-6 lg:grid-cols-12">
        {/* ---- Left: preview & compare ---- */}
        <div className="order-2 lg:order-1 lg:col-span-7">
          <div className="bg-card border-border/60 rounded-2xl border p-4 shadow-sm sm:p-5">
            {comparePanel}
          </div>
        </div>

        {/* ---- Right: control & upload ---- */}
        <div className="order-1 lg:order-2 lg:col-span-5">
          <div className="bg-card border-border/60 space-y-5 rounded-2xl border p-4 shadow-sm sm:p-5">
            {/* mode tabs */}
            <div className="bg-muted grid grid-cols-2 gap-1 rounded-xl p-1">
              {(
                [
                  ['single', t('workbench.mode_single')],
                  ['batch', t('workbench.mode_batch')],
              ] as Array<['single' | 'batch', string]>
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setMode(value)}
                  className={cn(
                    'rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors',
                    mode === value
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {label}
                  {value === 'batch' && (
                    <span className="text-primary ml-1.5 text-[10px] font-bold uppercase">
                      {t('workbench.batch_free')}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {/* engine cards */}
            <div>
              <div className="text-muted-foreground mb-1.5 text-xs font-semibold tracking-wide uppercase">
                {t('workbench.engine_label')}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['ai', t('workbench.engine_ai_title'), t('workbench.engine_ai_desc')],
                    ['fast', t('workbench.engine_fast_title'), t('workbench.engine_fast_desc')],
                ] as Array<[UpscaleEngine, string, string]>
                ).map(([value, title, desc]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setEngine(value)}
                    className={cn(
                      'rounded-xl border p-3 text-left transition-colors',
                      engine === value
                        ? 'border-primary bg-accent/60'
                        : 'border-border hover:bg-accent/40'
                    )}
                  >
                    <div className="text-sm font-semibold">{title}</div>
                    <div className="text-muted-foreground mt-0.5 text-xs">
                      {desc}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* scale */}
            <div>
              <div className="text-muted-foreground mb-1.5 text-xs font-semibold tracking-wide uppercase">
                {t('workbench.scale_label')}
              </div>
              <div className="grid grid-cols-4 gap-2">
                {(
                  [
                    ['2x', t('workbench.scale_2x')],
                    ['4x', t('workbench.scale_4x')],
                    ['hd', t('workbench.scale_hd')],
                    ['4k', t('workbench.scale_4k')],
                ] as Array<[ScaleMode, string]>
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setScale(value)}
                    className={cn(
                      'rounded-lg border px-2 py-1.5 text-sm font-medium whitespace-nowrap transition-colors',
                      scale === value
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border hover:bg-accent'
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* format + quality */}
            <div>
              <div className="text-muted-foreground mb-1.5 text-xs font-semibold tracking-wide uppercase">
                {t('workbench.format_label')}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['png', 'PNG'],
                    ['jpeg', 'JPG'],
                    ['webp', 'WEBP'],
                ] as Array<[OutputFormat, string]>
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setFormat(value)}
                    className={cn(
                      'rounded-lg border px-2 py-1.5 text-sm font-medium transition-colors',
                      format === value
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border hover:bg-accent'
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {format !== 'png' && (
                <div className="mt-3">
                  <div className="text-muted-foreground mb-1 flex justify-between text-xs">
                    <span>{t('workbench.quality_label')}</span>
                    <span className="font-mono tabular-nums">
                      {Math.round(quality * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={70}
                    max={100}
                    value={Math.round(quality * 100)}
                    onChange={(e) => setQuality(Number(e.target.value) / 100)}
                    className="accent-primary w-full"
                    aria-label={t('workbench.quality_label')}
                  />
                </div>
              )}
            </div>

            {mode === 'single' ? (
              /* ---- single upload ---- */
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/bmp,image/gif"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void runSingle(file);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDropActive(true);
                  }}
                  onDragLeave={() => setDropActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDropActive(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) void runSingle(file);
                  }}
                  className={cn(
                    'flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors',
                    dropActive
                      ? 'border-primary bg-accent/60'
                      : 'border-border hover:border-primary/50'
                  )}
                >
                  <Upload className="text-muted-foreground size-6" />
                  <span className="bg-primary text-primary-foreground inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold">
                    {t('workbench.upload_button')}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {t('workbench.upload_hint')}
                  </span>
                </div>
                <p className="text-muted-foreground mt-2 text-center text-[11px]">
                  {t('workbench.upload_formats')}
                </p>
                <div className="text-muted-foreground mt-2 flex items-center justify-center gap-3 text-[11px]">
                  <span>✓ {t('workbench.trust_free')}</span>
                  <span>✓ {t('workbench.trust_no_watermark')}</span>
                  <span>✓ {t('workbench.trust_local')}</span>
                </div>

                {/* AI large-image hint */}
                {source &&
                  engine === 'ai' &&
                  Math.max(source.width, source.height) >
                    AI_RECOMMENDED_MAX_EDGE && (
                    <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-300/60 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200">
                      <CircleAlert className="mt-0.5 size-3.5 shrink-0" />
                      <div>
                        {t('workbench.ai_large_hint')}
                        <button
                          type="button"
                          onClick={() => setEngine('fast')}
                          className="mt-1 block font-semibold underline underline-offset-2"
                        >
                          {t('workbench.ai_large_switch')} →
                        </button>
                      </div>
                    </div>
                  )}

                {/* progress */}
                {running && progress && (
                  <div className="mt-3">
                    <div className="text-muted-foreground mb-1 flex justify-between text-xs">
                      <span className="flex items-center gap-1.5">
                        <Loader2 className="size-3.5 animate-spin" />
                        {stageLabel}
                      </span>
                      <span className="font-mono tabular-nums">
                        {progress.percent}%
                      </span>
                    </div>
                    <div className="bg-muted h-1.5 overflow-hidden rounded-full">
                      <div
                        className="bg-primary h-full rounded-full transition-all"
                        style={{ width: `${progress.percent}%` }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => abortRef.current?.abort()}
                      className="mt-2 w-full rounded-lg border border-red-300 px-3 py-1.5 text-sm font-semibold text-red-600 hover:bg-red-50 dark:border-red-500/40 dark:hover:bg-red-950/40"
                    >
                      {t('workbench.cancel')}
                    </button>
                  </div>
                )}

                {error && (
                  <div className="mt-3 flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
                    <CircleAlert className="mt-0.5 size-3.5 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}
              </div>
            ) : (
              /* ---- batch queue ---- */
              <div>
                <input
                  ref={batchInputRef}
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp,image/bmp,image/gif"
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? []);
                    void addBatchFiles(files);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => batchInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      batchInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDropActive(true);
                  }}
                  onDragLeave={() => setDropActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDropActive(false);
                    void addBatchFiles(Array.from(e.dataTransfer.files ?? []));
                  }}
                  className={cn(
                    'flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors',
                    dropActive
                      ? 'border-primary bg-accent/60'
                      : 'border-border hover:border-primary/50'
                  )}
                >
                  <Upload className="text-muted-foreground size-6" />
                  <span className="bg-primary text-primary-foreground inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold">
                    {t('workbench.upload_button_batch')}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {t('workbench.upload_hint')}
                  </span>
                </div>
                <p className="text-muted-foreground mt-2 text-center text-[11px]">
                  {t('workbench.upload_formats')}
                </p>

                {notice && (
                  <div className="mt-3 flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
                    <CircleAlert className="mt-0.5 size-3.5 shrink-0" />
                    <span>{notice}</span>
                  </div>
                )}

                <ul className="mt-3 max-h-64 space-y-2 overflow-y-auto pr-1">
                  {items.length === 0 && (
                    <li className="text-muted-foreground rounded-lg border border-dashed px-3 py-4 text-center text-xs">
                      {t('workbench.batch_empty')}
                    </li>
                  )}
                  {items.map((item) => (
                    <li
                      key={item.id}
                      className="border-border flex items-center gap-3 rounded-lg border p-2"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.previewUrl}
                        alt=""
                        className="size-10 rounded-md border object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium">
                          {item.file.name}
                        </div>
                        <div className="text-muted-foreground font-mono text-[10px] tabular-nums">
                          {item.originalWidth}×{item.originalHeight}
                          {item.result
                            ? ` → ${item.result.width}×${item.result.height}`
                            : ''}
                        </div>
                        {item.status === 'processing' && (
                          <div className="bg-muted mt-1 h-1 overflow-hidden rounded-full">
                            <div
                              className="bg-primary h-full"
                              style={{ width: `${item.progress}%` }}
                            />
                          </div>
                        )}
                        {item.status === 'error' && (
                          <div className="mt-0.5 text-[10px] text-red-600">
                            {item.error}
                          </div>
                        )}
                      </div>
                      <span
                        className={cn(
                          'rounded-full px-2 py-0.5 text-[10px] font-semibold',
                          item.status === 'done' &&
                            'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300',
                          item.status === 'processing' &&
                            'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
                          item.status === 'error' &&
                            'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300',
                          item.status === 'pending' &&
                            'bg-muted text-muted-foreground'
                        )}
                      >
                        {t(`workbench.status_${item.status}`)}
                      </span>
                      <div className="flex items-center gap-1">
                        {item.result && (
                          <>
                            <button
                              type="button"
                              title={t('workbench.batch_preview')}
                              onClick={() => setPreviewItemId(item.id)}
                              className="text-muted-foreground hover:text-foreground p-1"
                            >
                              <Eye className="size-4" />
                            </button>
                            <a
                              href={item.result.url}
                              download={item.result.filename}
                              title={t('workbench.download', {
                                format: format.toUpperCase(),
                              })}
                              className="text-muted-foreground hover:text-foreground p-1"
                            >
                              <Download className="size-4" />
                            </a>
                          </>
                        )}
                        <button
                          type="button"
                          title={t('workbench.batch_remove')}
                          onClick={() => removeBatchItem(item.id)}
                          className="text-muted-foreground hover:text-destructive p-1"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="mt-3 flex gap-2">
                  {batchRunning ? (
                    <button
                      type="button"
                      onClick={() => batchAbortRef.current?.abort()}
                      className="flex-1 rounded-lg border border-red-300 px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 dark:border-red-500/40 dark:hover:bg-red-950/40"
                    >
                      {t('workbench.cancel')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={items.length === 0}
                      onClick={() => void runBatch()}
                      className="bg-primary text-primary-foreground hover:bg-primary/90 flex-1 rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-50"
                    >
                      {t('workbench.batch_upscale_all', {
                        count: items.filter((it) => it.status !== 'done').length,
                      })}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={
                      zipping ||
                      items.filter((it) => it.result).length === 0 ||
                      batchRunning
                    }
                    onClick={() => void downloadZip()}
                    className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-semibold hover:bg-accent disabled:opacity-50"
                  >
                    {zipping ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Download className="size-4" />
                    )}
                    {t('workbench.batch_download_zip')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
