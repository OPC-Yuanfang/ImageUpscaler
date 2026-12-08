import { upscaleWithAi } from './ai-engine';
import { computeTargetDimensions } from './dimensions';
import { FAST_UNSHARP, resizeCanvasWithPica } from './fast-engine';
import {
  MAX_FILE_SIZE_BYTES,
  QUALITY_RANGE,
  SUPPORTED_MIME_TYPES,
  UpscaleCancelledError,
  type BatchZipItem,
  type FileValidationResult,
  type OutputFormat,
  type UpscaleCallbacks,
  type UpscaleEngine,
  type UpscaleFileOptions,
  type UpscaleFileResult,
} from './types';

const FORMAT_MIME_MAP: Record<OutputFormat, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

const FORMAT_EXT_MAP: Record<OutputFormat, string> = {
  png: 'png',
  jpeg: 'jpg',
  webp: 'webp',
};

export function validateImageFile(
  file: Pick<File, 'type' | 'size'>
): FileValidationResult {
  if (file.size <= 0) {
    return { valid: false, errorCode: 'empty_file' };
  }
  if (
    !SUPPORTED_MIME_TYPES.includes(
      file.type as (typeof SUPPORTED_MIME_TYPES)[number]
    )
  ) {
    return { valid: false, errorCode: 'unsupported_type' };
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return { valid: false, errorCode: 'file_too_large' };
  }
  return { valid: true };
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export function buildOutputFilename(
  originalName: string,
  scale: UpscaleFileOptions['scale'],
  format: OutputFormat
): string {
  const trimmed = originalName.trim() || 'image';
  const lastDot = trimmed.lastIndexOf('.');
  const baseName = lastDot > 0 ? trimmed.slice(0, lastDot) : trimmed;
  const safeBase =
    baseName.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') ||
    'image';
  const ext = FORMAT_EXT_MAP[format] ?? 'png';
  return `${safeBase}-${scale}.${ext}`;
}

async function decodeImageFile(file: File): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file, {
    imageOrientation: 'from-image',
  });
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Failed to acquire 2D canvas context');
    ctx.drawImage(bitmap, 0, 0);
    return canvas;
  } finally {
    bitmap.close();
  }
}

function releaseCanvas(canvas: HTMLCanvasElement | null | undefined): void {
  if (canvas) {
    canvas.width = 0;
    canvas.height = 0;
  }
}

async function encodeCanvasToBlob(
  canvas: HTMLCanvasElement,
  format: OutputFormat,
  quality: number
): Promise<Blob> {
  const mime = FORMAT_MIME_MAP[format];
  const clampedQuality = Math.min(
    QUALITY_RANGE.max,
    Math.max(QUALITY_RANGE.min, quality)
  );

  // JPEG has no alpha channel: composite over white first.
  if (format === 'jpeg') {
    const flat = document.createElement('canvas');
    flat.width = canvas.width;
    flat.height = canvas.height;
    try {
      const flatCtx = flat.getContext('2d');
      if (!flatCtx) throw new Error('Failed to acquire 2D canvas context');
      flatCtx.fillStyle = '#ffffff';
      flatCtx.fillRect(0, 0, flat.width, flat.height);
      flatCtx.drawImage(canvas, 0, 0);
      const blob = await new Promise<Blob | null>((resolve) =>
        flat.toBlob(resolve, mime, clampedQuality)
      );
      if (!blob) throw new Error(`Failed to encode image as ${format}`);
      return blob;
    } finally {
      releaseCanvas(flat);
    }
  }

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, mime, format === 'png' ? undefined : clampedQuality)
  );
  if (!blob) throw new Error(`Failed to encode image as ${format}`);
  return blob;
}

export async function upscaleImageFile(
  file: File,
  options: UpscaleFileOptions,
  callbacks: UpscaleCallbacks = {}
): Promise<UpscaleFileResult> {
  const { engine, scale, format, quality = QUALITY_RANGE.default } = options;
  const { onProgress, signal } = callbacks;

  const validation = validateImageFile(file);
  if (!validation.valid) {
    throw new Error(`Invalid image file: ${validation.errorCode}`);
  }
  if (signal?.aborted) throw new UpscaleCancelledError();

  const startedAt = performance.now();
  onProgress?.('decoding', 2);

  const source = await decodeImageFile(file);
  if (signal?.aborted) {
    releaseCanvas(source);
    throw new UpscaleCancelledError();
  }

  const target = computeTargetDimensions(source.width, source.height, scale);
  // Capture before releaseCanvas() zeroes the canvas dimensions.
  const originalWidth = source.width;
  const originalHeight = source.height;

  let resultCanvas: HTMLCanvasElement;
  let backend: UpscaleFileResult['backend'];

  try {
    if (engine === 'ai') {
      const aiResult = await upscaleWithAi(
        {
          source,
          targetWidth: target.width,
          targetHeight: target.height,
        },
        {
          scale: 4,
          onProgress: (stage, percent, detail) => {
            if (stage !== 'done') onProgress?.(stage, percent, detail);
          },
          signal,
        }
      );
      resultCanvas = aiResult.canvas;
      backend = aiResult.backend;
    } else {
      onProgress?.('upscaling', 40, { backend: 'pica' });
      resultCanvas = await resizeCanvasWithPica(
        source,
        target.width,
        target.height,
        FAST_UNSHARP
      );
      onProgress?.('resizing', 85, { backend: 'pica' });
      backend = 'pica';
    }
  } finally {
    releaseCanvas(source);
  }

  if (signal?.aborted) {
    releaseCanvas(resultCanvas);
    throw new UpscaleCancelledError();
  }

  onProgress?.('encoding', 94, { backend });
  const blob = await encodeCanvasToBlob(resultCanvas, format, quality);
  releaseCanvas(resultCanvas);

  onProgress?.('done', 100, { backend });
  const durationMs = Math.max(1, Math.round(performance.now() - startedAt));

  return {
    engine,
    backend,
    blob,
    width: target.width,
    height: target.height,
    originalWidth,
    originalHeight,
    originalSize: file.size,
    outputSize: blob.size,
    durationMs,
    capped: target.capped,
    capReason: target.capReason,
    alreadyTargetOrLarger: target.alreadyTargetOrLarger,
    format,
    scale,
  };
}

export async function createBatchZip(items: BatchZipItem[]): Promise<Blob> {
  // Lazy import: keeps the CJS bundle out of the SSR pass (same as pica).
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const usedNames = new Set<string>();

  for (const item of items) {
    let name = item.filename || 'image.png';
    // Guarantee uniqueness even when the input list already contains
    // suffixed names (e.g. ['photo.png', 'photo-2.png', 'photo.png']).
    if (usedNames.has(name)) {
      const dot = name.lastIndexOf('.');
      const stem = dot > 0 ? name.slice(0, dot) : name;
      const ext = dot > 0 ? name.slice(dot) : '';
      let counter = 2;
      do {
        name = `${stem}-${counter}${ext}`;
        counter++;
      } while (usedNames.has(name));
    }
    usedNames.add(name);
    zip.file(name, item.blob);
  }

  return zip.generateAsync({ type: 'blob' });
}
