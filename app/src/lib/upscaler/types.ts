export type UpscaleEngine = 'ai' | 'fast';

export type ExecutionBackend = 'webgpu' | 'wasm' | 'pica';

export type ScaleMode = '2x' | '4x' | 'hd' | '4k';

export type OutputFormat = 'png' | 'jpeg' | 'webp';

export type UpscaleStage =
  | 'loading_model'
  | 'decoding'
  | 'upscaling'
  | 'resizing'
  | 'encoding'
  | 'done';

export interface UpscaleProgressDetail {
  tileIndex?: number;
  totalTiles?: number;
  backend?: ExecutionBackend;
}

export interface UpscaleFileOptions {
  engine: UpscaleEngine;
  scale: ScaleMode;
  format: OutputFormat;
  quality?: number; // 0.70 - 1.00, used for jpeg/webp
}

export interface UpscaleCallbacks {
  onProgress?: (
    stage: UpscaleStage,
    percent: number,
    detail?: UpscaleProgressDetail
  ) => void;
  signal?: AbortSignal;
}

export interface UpscaleFileResult {
  engine: UpscaleEngine;
  backend: ExecutionBackend;
  blob: Blob;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  originalSize: number;
  outputSize: number;
  durationMs: number;
  capped: boolean;
  capReason?: 'max_edge' | 'max_pixels';
  alreadyTargetOrLarger: boolean;
  format: OutputFormat;
  scale: ScaleMode;
}

export interface TargetDimensions {
  width: number;
  height: number;
  capped: boolean;
  capReason?: 'max_edge' | 'max_pixels';
  alreadyTargetOrLarger: boolean;
}

export interface Tile {
  inX: number;
  inY: number;
  inW: number;
  inH: number;
  outX: number;
  outY: number;
  outW: number;
  outH: number;
  cropX: number;
  cropY: number;
  /** Exact core (non-overlap) region width in output pixels. */
  coreW: number;
  /** Exact core (non-overlap) region height in output pixels. */
  coreH: number;
}

export type FileValidationErrorCode =
  | 'unsupported_type'
  | 'file_too_large'
  | 'empty_file';

export interface FileValidationResult {
  valid: boolean;
  errorCode?: FileValidationErrorCode;
}

export interface BatchZipItem {
  filename: string;
  blob: Blob;
}

export type SampleLicense = 'CC0' | 'Public Domain' | 'Original UI';

export interface ShowcaseSample {
  id: 'general' | 'portrait' | 'product' | 'scenery' | 'artwork' | 'text' | 'jpeg' | 'logo' | 'uhd';
  engine: UpscaleEngine;
  scale: ScaleMode;
  beforeSrc: string;
  afterSrc: string;
  beforeWidth: number;
  beforeHeight: number;
  afterWidth: number;
  afterHeight: number;
  license: SampleLicense;
}

export const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024;
export const MAX_BATCH_FILES = 10;
export const MAX_OUTPUT_EDGE = 8192;
export const MAX_OUTPUT_PIXELS = 33_554_432;
export const AI_RECOMMENDED_MAX_EDGE = 2048;
export const SUPPORTED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/bmp',
  'image/gif',
] as const;

export const QUALITY_RANGE = { min: 0.7, max: 1, default: 0.92 } as const;

export class UpscaleCancelledError extends Error {
  constructor(message = 'Upscale operation was cancelled') {
    super(message);
    this.name = 'UpscaleCancelledError';
  }
}
