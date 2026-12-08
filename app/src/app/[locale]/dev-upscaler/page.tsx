'use client';

import { useCallback, useMemo, useRef, useState } from 'react';

import {
  buildOutputFilename,
  formatFileSize,
  SHOWCASE_SAMPLES,
  upscaleImageFile,
  validateImageFile,
  type ExecutionBackend,
  type OutputFormat,
  type ScaleMode,
  type UpscaleEngine,
  type UpscaleStage,
} from '@/lib/upscaler';

interface RunResult {
  beforeUrl: string;
  url: string;
  width: number;
  height: number;
  outputSize: number;
  originalSize: number;
  originalWidth: number;
  originalHeight: number;
  durationMs: number;
  backend: ExecutionBackend;
  engine: UpscaleEngine;
  scale: ScaleMode;
  format: OutputFormat;
  filename: string;
}

const STAGE_LABELS: Record<UpscaleStage, string> = {
  loading_model: 'Loading AI model…',
  decoding: 'Decoding image…',
  upscaling: 'AI upscaling…',
  resizing: 'Resizing to target…',
  encoding: 'Encoding output…',
  done: 'Done',
};

const SCALE_OPTIONS: Array<{ value: ScaleMode; label: string }> = [
  { value: '2x', label: '2×' },
  { value: '4x', label: '4×' },
  { value: 'hd', label: 'HD 1080p' },
  { value: '4k', label: '4K UHD' },
];

const FORMAT_OPTIONS: Array<{ value: OutputFormat; label: string }> = [
  { value: 'png', label: 'PNG' },
  { value: 'jpeg', label: 'JPG' },
  { value: 'webp', label: 'WEBP' },
];

export default function DevUpscalerPage() {
  const [engine, setEngine] = useState<UpscaleEngine>('ai');
  const [scale, setScale] = useState<ScaleMode>('4x');
  const [format, setFormat] = useState<OutputFormat>('webp');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{
    stage: UpscaleStage;
    percent: number;
    detail?: { tileIndex?: number; totalTiles?: number; backend?: ExecutionBackend };
  } | null>(null);
  const [result, setResult] = useState<RunResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const runFile = useCallback(
    async (file: File) => {
      if (running) return;
      const validation = validateImageFile(file);
      if (!validation.valid) {
        setError(`Invalid file: ${validation.errorCode}`);
        return;
      }

      setError(null);
      setRunning(true);
      setProgress({ stage: 'decoding', percent: 0 });
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const outcome = await upscaleImageFile(
          file,
          { engine, scale, format, quality: 0.92 },
          {
            signal: controller.signal,
            onProgress: (stage, percent, detail) => setProgress({ stage, percent, detail }),
          }
        );
        const url = URL.createObjectURL(outcome.blob);
        const beforeUrl = URL.createObjectURL(file);
        setResult((prev) => {
          if (prev) {
            URL.revokeObjectURL(prev.url);
            URL.revokeObjectURL(prev.beforeUrl);
          }
          return {
            beforeUrl,
            url,
            width: outcome.width,
            height: outcome.height,
            outputSize: outcome.outputSize,
            originalSize: outcome.originalSize,
            originalWidth: outcome.originalWidth,
            originalHeight: outcome.originalHeight,
            durationMs: outcome.durationMs,
            backend: outcome.backend,
            engine: outcome.engine,
            scale: outcome.scale,
            format: outcome.format,
            filename: buildOutputFilename(file.name, scale, format),
          };
        });
      } catch (err) {
        if (err instanceof Error && err.name === 'UpscaleCancelledError') {
          setError('Cancelled.');
        } else {
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        setRunning(false);
        setProgress(null);
        abortRef.current = null;
      }
    },
    [engine, scale, format, running]
  );

  const loadSample = useCallback(
    async (sampleId: string) => {
      const sample = SHOWCASE_SAMPLES.find((s) => s.id === sampleId);
      if (!sample || running) return;
      try {
        const response = await fetch(sample.beforeSrc);
        const blob = await response.blob();
        const file = new File([blob], `${sample.id}-before.jpg`, {
          type: 'image/jpeg',
        });
        await runFile(file);
      } catch {
        setError(`Failed to load sample: ${sampleId}`);
      }
    },
    [runFile, running]
  );

  const handleFileChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (file) void runFile(file);
      event.target.value = '';
    },
    [runFile]
  );

  const progressLabel = useMemo(() => {
    if (!progress) return '';
    const base = STAGE_LABELS[progress.stage];
    if (progress.detail?.totalTiles) {
      return `${base} tile ${progress.detail.tileIndex}/${progress.detail.totalTiles}`;
    }
    return base;
  }, [progress]);

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <div className="mb-2 flex items-center gap-3">
        <h1 className="text-2xl font-bold tracking-tight">
          Upscaler Engine — Dev Verification
        </h1>
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
          TEMP PAGE · remove when workbench lands
        </span>
      </div>
      <p className="mb-6 text-sm text-gray-500">
        Real browser run of the open-source dual engine: Real-ESRGAN ONNX
        (WebGPU → WASM fallback) or pica fast resample. Everything runs locally
        in this tab.
      </p>

      {/* Controls */}
      <div className="mb-6 grid gap-4 rounded-xl border p-4 sm:grid-cols-3">
        <div>
          <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500">
            Engine
          </div>
          <div className="flex gap-2">
            {(['ai', 'fast'] as UpscaleEngine[]).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setEngine(value)}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
                  engine === value
                    ? 'bg-blue-600 text-white'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                {value === 'ai' ? 'AI (Real-ESRGAN)' : 'Fast (pica)'}
              </button>
            ))}
          </div>
        </div>
        <div>
          <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500">
            Scale
          </div>
          <div className="flex gap-2">
            {SCALE_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setScale(option.value)}
                className={`rounded-lg px-2.5 py-1.5 text-sm font-medium ${
                  scale === option.value
                    ? 'bg-blue-600 text-white'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500">
            Format
          </div>
          <div className="flex gap-2">
            {FORMAT_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setFormat(option.value)}
                className={`rounded-lg px-2.5 py-1.5 text-sm font-medium ${
                  format === option.value
                    ? 'bg-blue-600 text-white'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Samples + upload */}
      <div className="mb-6 rounded-xl border p-4">
        <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
          Try a sample (runs the real AI on the low-res original)
        </div>
        <div className="mb-4 flex flex-wrap gap-2">
          {SHOWCASE_SAMPLES.map((sample) => (
            <button
              key={sample.id}
              type="button"
              disabled={running}
              onClick={() => void loadSample(sample.id)}
              className="rounded-lg border px-3 py-1.5 text-sm font-medium hover:bg-blue-50 disabled:opacity-50"
            >
              {sample.id}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/bmp,image/gif"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            disabled={running}
            onClick={() => fileInputRef.current?.click()}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            Upload Image
          </button>
          {running && (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="rounded-lg border border-red-300 px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-50"
            >
              Cancel
            </button>
          )}
        </div>
        {running && progress && (
          <div className="mt-3">
            <div className="mb-1 flex justify-between text-xs text-gray-500">
              <span>{progressLabel}</span>
              <span className="font-mono tabular-nums">{progress.percent}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-gray-200">
              <div
                className="h-full rounded-full bg-blue-600 transition-all"
                style={{ width: `${progress.percent}%` }}
              />
            </div>
          </div>
        )}
        {error && (
          <div className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        )}
      </div>

      {/* Result */}
      {result && (
        <div className="rounded-xl border p-4">
          <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-blue-100 px-2 py-0.5 font-semibold text-blue-800">
              {result.engine === 'ai'
                ? `Real-ESRGAN · ${result.backend.toUpperCase()}`
                : `pica fast · ${result.backend}`}
            </span>
            <span className="rounded-full bg-gray-100 px-2 py-0.5 font-semibold text-gray-700">
              {result.scale}
            </span>
            <span className="rounded-full bg-gray-100 px-2 py-0.5 font-semibold text-gray-700">
              {result.format.toUpperCase()}
            </span>
          </div>
          <div className="mb-3 font-mono text-xs tabular-nums text-gray-600">
            {result.originalWidth}×{result.originalHeight} (
            {formatFileSize(result.originalSize)}) → {result.width}×
            {result.height} ({formatFileSize(result.outputSize)}) ·{' '}
            {(result.durationMs / 1000).toFixed(2)}s
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <figure>
              <figcaption className="mb-1 text-xs font-semibold uppercase text-gray-400">
                Before ({result.originalWidth}×{result.originalHeight})
              </figcaption>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={result.beforeUrl}
                alt="Original low resolution"
                className="w-full rounded-lg border"
                style={{ imageRendering: 'pixelated' }}
              />
            </figure>
            <figure>
              <figcaption className="mb-1 text-xs font-semibold uppercase text-gray-400">
                After — real engine output ({result.width}×{result.height})
              </figcaption>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={result.url}
                alt="Upscaled result"
                className="w-full rounded-lg border"
              />
            </figure>
          </div>
          <a
            href={result.url}
            download={result.filename}
            className="mt-4 inline-block rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Download {result.filename}
          </a>
        </div>
      )}
    </div>
  );
}
