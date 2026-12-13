'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  CircleAlert,
  Download,
  Eye,
  ImagePlus,
  Info,
  Loader2,
  LockKeyhole,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';

import {
  AI_RECOMMENDED_MAX_EDGE,
  buildOutputFilename,
  computeTargetDimensions,
  createBatchZip,
  EXTRA_SAMPLES,
  formatFileSize,
  getSampleById,
  MAX_BATCH_FILES,
  SHOWCASE_SAMPLES,
  UpscaleCancelledError,
  upscaleImageFile,
  validateImageFile,
  type ExecutionBackend,
  type OutputFormat,
  type ScaleMode,
  type UpscaleEngine,
  type UpscaleProgressDetail,
  type UpscaleStage,
} from '@/lib/upscaler';
import { cn } from '@/lib/utils';
import { useConsent } from '@/components/consent/consent-provider';
import {
  BeforeAfterSlider,
  type CompareViewMode,
} from '@/components/upscaler/before-after-slider';

import { trackUpscale, type UpscaleSettings } from './track';

const VALIDATION_REASON: Record<string, string> = {
  unsupported_type: 'Unsupported file type',
  file_too_large: 'File exceeds the 20 MB limit',
  empty_file: 'File is empty',
};

interface SingleResult {
  settings: UpscaleSettings;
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
    settings: UpscaleSettings;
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

  const [advanced, setAdvanced] = useState(false);
  const { ready, state } = useConsent();
  const track = useCallback(
    (...args: Parameters<typeof trackUpscale>) => {
      if (ready && state.analytics) trackUpscale(...args);
    },
    [ready, state.analytics]
  );

  // ---- single mode ----
  const [sampleId, setSampleId] = useState(
    initialPreset?.sampleId ?? SHOWCASE_SAMPLES[0].id
  );
  const [source, setSource] = useState<{
    file: File;
    input: 'sample' | 'file';
    previewUrl: string;
    width: number;
    height: number;
  } | null>(null);
  const [loadingSample, setLoadingSample] = useState(false);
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
  const [addingFiles, setAddingFiles] = useState(false);
  const [batchRunning, setBatchRunning] = useState(false);
  const [previewItemId, setPreviewItemId] = useState<string | null>(null);
  const [zipping, setZipping] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const batchAbortRef = useRef<AbortController | null>(null);

  const [dropActive, setDropActive] = useState(false);

  // Release the last previews on navigation, too. File changes and removals
  // revoke their own object URLs as soon as they leave the workbench.
  const current = useRef({ source, result, items });
  useEffect(() => {
    current.current = { source, result, items };
  }, [source, result, items]);
  useEffect(
    () => () => {
      abortRef.current?.abort();
      batchAbortRef.current?.abort();
      const last = current.current;
      if (last.source) URL.revokeObjectURL(last.source.previewUrl);
      if (last.result) URL.revokeObjectURL(last.result.url);
      for (const item of last.items) {
        URL.revokeObjectURL(item.previewUrl);
        if (item.result) URL.revokeObjectURL(item.result.url);
      }
    },
    []
  );

  const runSingle = useCallback(
    async (file: File, input: 'file' | 'sample' = 'file') => {
      if (abortRef.current) return;
      const validation = validateImageFile(file);
      if (!validation.valid) {
        setError(
          t('workbench.error_invalid', {
            reason:
              VALIDATION_REASON[validation.errorCode ?? ''] ?? 'Invalid file',
          })
        );
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;
      const settings = { engine, scale, format, quality };
      track('start', input, settings);
      setViewMode('split');
      setResult((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return null;
      });
      setError(null);
      setRunning(true);
      setProgress({ stage: 'decoding', percent: 2 });
      const { w, h } = await measureImage(file);
      const previewUrl = URL.createObjectURL(file);
      setSource((prev) => {
        if (prev) URL.revokeObjectURL(prev.previewUrl);
        return { file, input, previewUrl, width: w, height: h };
      });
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
        if (controller.signal.aborted) throw new UpscaleCancelledError();
        track('complete', input, settings);
        const url = URL.createObjectURL(outcome.blob);
        setResult((prev) => {
          if (prev) URL.revokeObjectURL(prev.url);
          return {
            settings,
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
        track(
          err instanceof UpscaleCancelledError ? 'cancel' : 'error',
          input,
          settings
        );
        if (err instanceof UpscaleCancelledError) {
          setError(null);
        } else {
          setError(t('workbench.error_generic'));
        }
      } finally {
        setRunning(false);
        setProgress(null);
        abortRef.current = null;
      }
    },
    [engine, scale, format, quality, track, t]
  );

  const trySample = useCallback(
    async (id: string) => {
      const sample = getSampleById(id);
      if (!sample) return;
      setLoadingSample(true);
      try {
        const response = await fetch(sample.beforeSrc);
        if (!response.ok) throw new Error('Sample unavailable');
        const blob = await response.blob();
        await runSingle(
          new File([blob], sample.beforeSrc.split('/').pop()!, {
            type: blob.type,
          }),
          'sample'
        );
      } catch {
        setError(t('workbench.sample_failed'));
      } finally {
        setLoadingSample(false);
      }
    },
    [runSingle, t]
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
      if (mode !== 'single' || running || loadingSample) return;
      const file = Array.from(e.clipboardData?.files ?? []).find((f) =>
        f.type.startsWith('image/')
      );
      if (file) void runSingle(file);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [mode, running, loadingSample, runSingle]);

  // ---- batch helpers ----
  const addBatchFiles = useCallback(
    async (files: File[]) => {
      setNotice(null);
      const accepted: BatchItem[] = [];
      let rejected = 0;
      for (const file of files) {
        if (items.length + accepted.length >= MAX_BATCH_FILES) {
          rejected++;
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
          items.length < MAX_BATCH_FILES &&
            accepted.length === 0 &&
            files.length === 1
            ? t('workbench.error_invalid', {
                reason: 'Unsupported or oversized file',
              })
            : t('workbench.error_too_many')
        );
      }
    },
    [items.length, t]
  );

  function handleFiles(files: File[]) {
    if (!files.length || busy) return;
    if (mode === 'single' && files.length === 1) {
      void runSingle(files[0]);
    } else {
      setMode('batch');
      setAddingFiles(true);
      void addBatchFiles(files).finally(() => setAddingFiles(false));
    }
  }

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

    const settings = { engine, scale, format, quality };
    const pending = items.filter((it) => it.status !== 'done');
    for (const item of pending) {
      if (controller.signal.aborted) break;
      track('start', 'batch', settings);
      setItems((prev) =>
        prev.map((it) =>
          it.id === item.id
            ? {
                ...it,
                status: 'processing' as const,
                progress: 2,
                error: undefined,
              }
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
        if (controller.signal.aborted) throw new UpscaleCancelledError();
        track('complete', 'batch', settings);
        const url = URL.createObjectURL(outcome.blob);
        setItems((prev) =>
          prev.map((it) =>
            it.id === item.id
              ? {
                  ...it,
                  status: 'done' as const,
                  progress: 100,
                  result: {
                    settings,
                    url,
                    blob: outcome.blob,
                    filename: buildOutputFilename(
                      item.file.name,
                      scale,
                      format
                    ),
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
        track(
          err instanceof UpscaleCancelledError ? 'cancel' : 'error',
          'batch',
          settings
        );
        setItems((prev) =>
          prev.map((it) =>
            it.id === item.id
              ? {
                  ...it,
                  status:
                    err instanceof UpscaleCancelledError
                      ? ('pending' as const)
                      : ('error' as const),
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
  }, [batchRunning, engine, scale, format, quality, items, track]);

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
      track('zip', 'batch', done[0].result!.settings, done.length);
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch {
      setNotice(t('workbench.batch_failed'));
    } finally {
      setZipping(false);
    }
  }, [items, t, track]);

  const activeSample = useMemo(
    () => getSampleById(sampleId) ?? SHOWCASE_SAMPLES[0],
    [sampleId]
  );

  // Keep a tool's example available when another thumbnail is selected.
  const extra = EXTRA_SAMPLES.find((s) => s.id === initialPreset?.sampleId);
  const chipSamples = extra
    ? [
        extra,
        ...SHOWCASE_SAMPLES.filter((s) => s.beforeSrc !== extra.beforeSrc),
      ].slice(0, 6)
    : SHOWCASE_SAMPLES;

  const previewItem = useMemo(
    () => items.find((it) => it.id === previewItemId && it.result) ?? null,
    [items, previewItemId]
  );

  const showUserCompare =
    mode === 'single'
      ? result
      : previewItem?.result
        ? {
            settings: previewItem.result.settings,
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
        : null;

  // The download must reflect the format that was actually generated, not the
  // currently selected one (which may not have been re-run yet).
  const resultFormatLabel =
    showUserCompare?.format === 'jpeg'
      ? 'JPG'
      : (showUserCompare?.format.toUpperCase() ?? '');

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

  const busy =
    running || batchRunning || zipping || loadingSample || addingFiles;
  const target =
    mode === 'single' && source?.width
      ? computeTargetDimensions(source.width, source.height, scale)
      : null;
  const pendingCount = items.filter((it) => !it.result).length;
  const changed =
    result &&
    (result.settings.scale !== scale ||
      result.settings.format !== format ||
      result.settings.engine !== engine ||
      (format !== 'png' && result.settings.quality !== quality));
  const visibleResult = showUserCompare?.url;
  useEffect(() => {
    if (!visibleResult) return;
    const top = document
      .getElementById('workbench')
      ?.getBoundingClientRect().top;
    if (
      window.matchMedia('(max-width: 1023px)').matches ||
      (top !== undefined && top < 50)
    ) {
      document.getElementById('workbench')?.scrollIntoView({ block: 'start' });
    }
  }, [visibleResult]);

  const comparePanel = showUserCompare ? (
    <div className="flex flex-col gap-4">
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
            aria-pressed={viewMode === value}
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
      <div
        role="status"
        className="text-muted-foreground bg-card rounded-lg border px-3 py-2 font-mono text-xs tabular-nums"
      >
        {showUserCompare.originalWidth}×{showUserCompare.originalHeight} (
        {formatFileSize(showUserCompare.originalSize)}) →{' '}
        {showUserCompare.width}×{showUserCompare.height} (
        {formatFileSize(showUserCompare.outputSize)}) ·{' '}
        {(showUserCompare.durationMs / 1000).toFixed(2)}s ·{' '}
        {showUserCompare.backend.toUpperCase()}
      </div>

      {(showUserCompare.capped || showUserCompare.alreadyTargetOrLarger) && (
        <div className="text-muted-foreground bg-muted/40 flex items-start gap-2 rounded-lg border px-3 py-2 text-xs">
          <Info className="text-primary mt-0.5 size-3.5 shrink-0" />
          {showUserCompare.capped
            ? showUserCompare.capReason === 'max_pixels'
              ? t('workbench.capped_pixels')
              : t('workbench.capped_edge')
            : t('workbench.already_target')}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 lg:order-first">
        <a
          href={showUserCompare.url}
          download={showUserCompare.filename}
          onClick={() =>
            track(
              'download',
              mode === 'batch' ? 'batch' : source!.input,
              showUserCompare.settings
            )
          }
          className={cn(
            'inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold',
            'bg-primary text-primary-foreground hover:bg-primary/90'
          )}
        >
          <Download className="size-4" />
          {t('workbench.download', { format: resultFormatLabel })}
        </a>
        <button
          type="button"
          onClick={() => {
            if (mode === 'single') clearSingle();
            else setPreviewItemId(null);
          }}
          className="hover:bg-accent inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium"
        >
          <X className="size-4" />
          {mode === 'single' ? t('workbench.clear') : t('workbench.closed')}
        </button>
      </div>
    </div>
  ) : mode === 'single' && running && source ? (
    <div className="bg-muted relative aspect-[4/3] overflow-hidden rounded-xl">
      <img
        src={source.previewUrl}
        alt=""
        className="size-full object-contain"
      />
      <span className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-black/70 px-4 py-2 text-sm whitespace-nowrap text-white">
        {t('workbench.loading_preview')}
      </span>
    </div>
  ) : (
    <div>
      <BeforeAfterSlider
        key={activeSample.id}
        beforeSrc={activeSample.beforeSrc}
        afterSrc={activeSample.afterSrc}
        alt={
          t('workbench.sample_names.' + activeSample.id) +
          ' before and after AI upscaling'
        }
        beforeLabel={t('workbench.before_label')}
        afterLabel={t('workbench.after_label')}
        viewMode="split"
      />
      <div className="text-muted-foreground mt-3 flex flex-wrap items-center justify-between gap-1 text-xs">
        <span>{t('workbench.samples_title')}</span>
        <span className="tabular-nums">
          {t('workbench.sample_meta', {
            beforeW: activeSample.beforeWidth,
            beforeH: activeSample.beforeHeight,
            afterW: activeSample.afterWidth,
            afterH: activeSample.afterHeight,
            scale: t('workbench.scale_' + activeSample.scale),
          })}
        </span>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 gap-2 sm:gap-2.5">
          {chipSamples.map((sample) => (
            <button
              disabled={busy}
              key={sample.id}
              type="button"
              aria-pressed={sample.id === activeSample.id}
              title={t('workbench.sample_names.' + sample.id)}
              onClick={() => setSampleId(sample.id)}
              className="bg-muted hover:ring-primary/40 aria-pressed:ring-primary ring-offset-card aspect-square w-full max-w-12 min-w-0 overflow-hidden rounded-lg transition-shadow hover:ring-2 aria-pressed:ring-2 aria-pressed:ring-offset-2"
            >
              <img
                src={sample.beforeSrc}
                alt={t('workbench.sample_names.' + sample.id)}
                className="size-full object-cover"
              />
            </button>
          ))}
        </div>
        {mode === 'single' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void trySample(activeSample.id)}
            className="text-primary hover:bg-accent inline-flex w-full items-center justify-center gap-1.5 rounded-lg border px-3 py-2.5 text-sm font-semibold transition-colors disabled:opacity-50 sm:w-auto"
          >
            {t('workbench.try_sample')} <ArrowRight className="size-4" />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div id="workbench" className="scroll-mt-20">
      <div className="grid items-start gap-5 lg:grid-cols-12 lg:gap-6">
        <div
          className={cn(
            'min-w-0 lg:order-1 lg:col-span-7',
            showUserCompare ? 'order-1' : 'order-2'
          )}
        >
          <div className="bg-card rounded-2xl border p-3 shadow-sm sm:p-4">
            {comparePanel}
          </div>
        </div>
        <div
          className={cn(
            'min-w-0 lg:order-2 lg:col-span-5',
            !advanced &&
              !showUserCompare &&
              !running &&
              !items.length &&
              'lg:self-stretch',
            showUserCompare ? 'order-2' : 'order-1'
          )}
        >
          <div className="bg-card flex h-full flex-col gap-4 rounded-2xl border p-4 shadow-sm sm:gap-5 sm:p-6">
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
                  disabled={busy}
                  aria-pressed={mode === value}
                  onClick={() => {
                    setMode(value);
                    setViewMode('split');
                  }}
                  className={cn(
                    'rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors',
                    mode === value
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,image/bmp,image/gif"
              onChange={(e) => {
                handleFiles(Array.from(e.target.files ?? []));
                e.target.value = '';
              }}
              className="hidden"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDropActive(true);
              }}
              onDragLeave={() => setDropActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDropActive(false);
                handleFiles(Array.from(e.dataTransfer.files));
              }}
              className={cn(
                'group flex w-full flex-col items-center justify-center gap-3 rounded-xl border-[1.5px] border-dashed px-3 text-center transition-colors disabled:opacity-60',
                (source && mode === 'single') ||
                  (mode === 'batch' && items.length)
                  ? 'py-4'
                  : 'py-6 sm:py-10 lg:flex-1',
                dropActive
                  ? 'border-primary bg-accent'
                  : 'border-primary/35 bg-primary/[.035] hover:bg-primary/[.07] hover:border-primary'
              )}
            >
              {!(mode === 'single' ? source : items.length) && (
                <ImagePlus
                  strokeWidth={1.6}
                  className="text-primary size-8 sm:size-10"
                />
              )}
              <span className="bg-primary text-primary-foreground group-hover:bg-primary/90 inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3 text-base font-semibold shadow-sm">
                <Upload className="size-4.5" />
                {mode === 'single'
                  ? t(
                      source
                        ? 'workbench.change_image'
                        : 'workbench.upload_button'
                    )
                  : t(
                      items.length
                        ? 'workbench.batch_add'
                        : 'workbench.upload_button_batch'
                    )}
              </span>
              <span className="text-muted-foreground text-sm">
                {t(
                  mode === 'single'
                    ? 'workbench.upload_hint'
                    : 'workbench.batch_hint'
                )}
              </span>
              <span className="text-muted-foreground text-xs">
                {t('workbench.upload_formats')}
              </span>
            </button>
            <fieldset disabled={busy} className="min-w-0 space-y-4">
              {/* scale */}
              <div>
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-1">
                  <span className="text-sm font-semibold">
                    {t('workbench.scale_label')}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {t('workbench.scale_hint.' + scale)}
                  </span>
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
                      aria-pressed={scale === value}
                      onClick={() => setScale(value)}
                      className={cn(
                        'rounded-lg border px-2 py-2.5 text-sm font-semibold whitespace-nowrap transition-colors',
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

              <div className="border-t pt-3.5">
                <button
                  type="button"
                  onClick={() => setAdvanced(!advanced)}
                  aria-expanded={advanced}
                  aria-label={t('workbench.advanced')}
                  className="hover:text-primary flex w-full flex-wrap items-center gap-2 text-sm font-medium"
                >
                  <SlidersHorizontal className="size-4" />
                  {t('workbench.advanced')}
                  <span className="text-muted-foreground ml-auto text-xs font-normal">
                    {engine === 'ai' ? 'AI' : 'Fast'} ·{' '}
                    {format === 'jpeg' ? 'JPG' : format.toUpperCase()}
                  </span>
                  <ChevronDown
                    className={cn(
                      'size-4 transition-transform',
                      advanced && 'rotate-180'
                    )}
                  />
                </button>
                {advanced && (
                  <div className="mt-4 space-y-4">
                    {/* engine cards */}
                    <div>
                      <div className="text-muted-foreground mb-1.5 text-xs font-semibold tracking-wide uppercase">
                        {t('workbench.engine_label')}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {(
                          [
                            [
                              'ai',
                              t('workbench.engine_ai_title'),
                              t('workbench.engine_ai_desc'),
                            ],
                            [
                              'fast',
                              t('workbench.engine_fast_title'),
                              t('workbench.engine_fast_desc'),
                            ],
                          ] as Array<[UpscaleEngine, string, string]>
                        ).map(([value, title, desc]) => (
                          <button
                            key={value}
                            type="button"
                            aria-pressed={engine === value}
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
                            aria-pressed={format === value}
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
                            onChange={(e) =>
                              setQuality(Number(e.target.value) / 100)
                            }
                            className="accent-primary w-full"
                            aria-label={t('workbench.quality_label')}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </fieldset>

            {mode === 'single' ? (
              <div className="empty:hidden">
                {source && !running && (!result || changed) && (
                  <button
                    type="button"
                    onClick={() => void runSingle(source.file, source.input)}
                    className="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold"
                  >
                    <RefreshCw className="size-4" />
                    {t(result ? 'workbench.rerun' : 'workbench.retry')}
                    {target && (
                      <span className="tabular-nums">
                        {target.width} × {target.height}
                      </span>
                    )}
                  </button>
                )}
                {/* AI large-image hint */}
                {source &&
                  !running &&
                  engine === 'ai' &&
                  Math.max(source.width, source.height) >
                    AI_RECOMMENDED_MAX_EDGE && (
                    <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-300/60 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200">
                      <CircleAlert className="mt-0.5 size-3.5 shrink-0" />
                      <div>
                        {t('workbench.ai_large_hint')}
                        <button
                          type="button"
                          onClick={() => {
                            setEngine('fast');
                            setAdvanced(true);
                          }}
                          className="mt-1 block font-semibold underline underline-offset-2"
                        >
                          {t('workbench.ai_large_switch')} →
                        </button>
                      </div>
                    </div>
                  )}

                {/* progress */}
                {running && progress && (
                  <div role="status" className="mt-3">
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
                  <div
                    role="alert"
                    className="mt-3 flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300"
                  >
                    <CircleAlert className="mt-0.5 size-3.5 shrink-0" />
                    <span>{error}</span>
                  </div>
                )}
              </div>
            ) : (
              /* ---- batch queue ---- */
              <div className={items.length || notice ? '' : 'hidden'}>
                {notice && (
                  <div
                    role="alert"
                    className="mt-3 flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300"
                  >
                    <CircleAlert className="mt-0.5 size-3.5 shrink-0" />
                    <span>{notice}</span>
                  </div>
                )}

                <ul className="mt-3 max-h-64 space-y-2 overflow-y-auto pr-1">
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
                              onClick={() =>
                                track(
                                  'download',
                                  'batch',
                                  item.result!.settings
                                )
                              }
                              title={t('workbench.download', {
                                format:
                                  item.result.format === 'jpeg'
                                    ? 'JPG'
                                    : item.result.format.toUpperCase(),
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
                          disabled={busy}
                          onClick={() => removeBatchItem(item.id)}
                          className="text-muted-foreground hover:text-destructive p-1"
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="mt-3 flex flex-wrap gap-2">
                  {batchRunning ? (
                    <button
                      type="button"
                      onClick={() => batchAbortRef.current?.abort()}
                      className="flex-1 rounded-lg border border-red-300 px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 dark:border-red-500/40 dark:hover:bg-red-950/40"
                    >
                      {t('workbench.cancel')}
                    </button>
                  ) : pendingCount ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runBatch()}
                      className="bg-primary text-primary-foreground hover:bg-primary/90 flex-1 rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-50"
                    >
                      {t('workbench.batch_upscale_all', {
                        count: pendingCount,
                      })}
                    </button>
                  ) : (
                    <span
                      role="status"
                      className="text-muted-foreground flex flex-1 items-center text-sm"
                    >
                      {t('workbench.batch_ready', { count: items.length })}
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={busy || !items.some((it) => it.result)}
                    onClick={() => void downloadZip()}
                    className={cn(
                      'inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-50',
                      pendingCount
                        ? 'hover:bg-accent'
                        : 'bg-primary hover:bg-primary/90 text-primary-foreground'
                    )}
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
            <p className="text-muted-foreground flex items-center justify-center gap-1.5 text-xs">
              <LockKeyhole className="size-3.5" /> {t('workbench.trust_local')}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
