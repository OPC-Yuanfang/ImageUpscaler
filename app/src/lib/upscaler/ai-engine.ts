import { computeTiles } from './tiling';
import { resizeCanvasWithPica } from './fast-engine';
import {
  UpscaleCancelledError,
  type ExecutionBackend,
  type UpscaleProgressDetail,
  type UpscaleStage,
} from './types';

export type OrtModule = typeof import('onnxruntime-web/webgpu');

export interface AiEngineOptions {
  /** Exact target scale ratio (2, 4, or custom factor) for the final resize. */
  scale: number;
  onProgress?: (
    stage: UpscaleStage,
    percent: number,
    detail?: UpscaleProgressDetail
  ) => void;
  signal?: AbortSignal;
}

export interface AiUpscaleInput {
  source: HTMLCanvasElement;
  /** Exact final output dimensions (after clamping / non-4x modes). */
  targetWidth: number;
  targetHeight: number;
}

export interface AiUpscaleOutput {
  canvas: HTMLCanvasElement;
  backend: ExecutionBackend;
}

interface LoadedSession {
  session: import('onnxruntime-web/webgpu').InferenceSession;
  backend: ExecutionBackend;
  inputName: string;
  outputName: string;
}

const sessionCache = new Map<ExecutionBackend, LoadedSession>();
let cachedOrt: OrtModule | null = null;

export const WEBGPU_TILE_SIZE = 192;
export const WASM_TILE_SIZE = 128;
export const TILE_PAD = 16;
export const AI_NATIVE_SCALE = 4;

const ORT_DIST_CDN =
  'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist';

/** Self-hosted 52 KB ESM glue; CDN copy is the fallback. */
const ORT_GLUE_LOCAL = '/ort/ort-wasm-simd-threaded.asyncify.mjs';
const ORT_GLUE_CDN = `${ORT_DIST_CDN}/ort-wasm-simd-threaded.asyncify.mjs`;
const ORT_CDN_WASM = `${ORT_DIST_CDN}/ort-wasm-simd-threaded.asyncify.wasm`;

/**
 * Point ORT at its runtime files. `wasmPaths` object fields take FULL file
 * paths (not prefixes) in ORT >= 1.19.
 *
 * The glue is fetched and imported via a blob URL: Vite dev appends `?import`
 * to wasmPaths-driven dynamic imports and then fails to resolve public/ files
 * through its module pipeline, while a blob URL stays fully native in both
 * dev and production. The ~27 MB asyncify .wasm binary exceeds Cloudflare's
 * 25 MiB per-file static asset limit, so it always comes from the pinned CDN.
 */
async function setWasmPaths(ort: OrtModule): Promise<void> {
  try {
    const glueResp = await fetch(ORT_GLUE_LOCAL);
    if (glueResp.ok) {
      const glueText = await glueResp.text();
      const glueBlobUrl = URL.createObjectURL(
        new Blob([glueText], { type: 'text/javascript' })
      );
      ort.env.wasm.wasmPaths = { mjs: glueBlobUrl, wasm: ORT_CDN_WASM };
      return;
    }
  } catch {
    // fall through to CDN glue
  }
  ort.env.wasm.wasmPaths = { mjs: ORT_GLUE_CDN, wasm: ORT_CDN_WASM };
}

/**
 * Dynamically load onnxruntime-web (browser only).
 * Never imported statically so it stays out of the SSR/Workers server bundle.
 */
async function loadOrt(): Promise<OrtModule> {
  if (cachedOrt) return cachedOrt;

  const ort = await import('onnxruntime-web/webgpu');

  ort.env.wasm.numThreads = 1; // keep COOP/COEP-free setups working
  await setWasmPaths(ort);

  cachedOrt = ort as OrtModule;
  return cachedOrt;
}

async function hasWebGpu(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !('gpu' in navigator)) {
      return false;
    }
    const adapter = await (
      navigator as Navigator & {
        gpu: { requestAdapter(): Promise<unknown> };
      }
    ).gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

export async function ensureAiSession(
  onProgress?: (
    stage: UpscaleStage,
    percent: number,
    detail?: UpscaleProgressDetail
  ) => void,
  signal?: AbortSignal
): Promise<LoadedSession> {
  const cached = sessionCache.get('webgpu') ?? sessionCache.get('wasm');
  if (cached) return cached;

  const ort = await loadOrt();
  if (signal?.aborted) throw new UpscaleCancelledError();

  const useWebGpu = await hasWebGpu();
  const attempts: Array<{
    backend: ExecutionBackend;
    model: string;
    eps: string[];
  }> = useWebGpu
    ? [
        {
          backend: 'webgpu',
          model: '/models/realesrgan/model_fp16.onnx',
          eps: ['webgpu'],
        },
        {
          backend: 'wasm',
          model: '/models/realesrgan/model.onnx',
          eps: ['wasm'],
        },
      ]
    : [
        {
          backend: 'wasm',
          model: '/models/realesrgan/model.onnx',
          eps: ['wasm'],
        },
      ];

  const attemptErrors: string[] = [];
  for (const attempt of attempts) {
    if (signal?.aborted) throw new UpscaleCancelledError();
    try {
      onProgress?.('loading_model', 6, { backend: attempt.backend });
      const session = await ort.InferenceSession.create(attempt.model, {
        executionProviders: attempt.eps,
      });
      const loaded: LoadedSession = {
        session,
        backend: attempt.backend,
        inputName: session.inputNames[0],
        outputName: session.outputNames[0],
      };
      sessionCache.set(attempt.backend, loaded);
      onProgress?.('loading_model', 16, { backend: attempt.backend });
      return loaded;
    } catch (error) {
      // ORT caches a failed wasm init across attempts in the same page, so
      // later attempts can fail with a generic "previous call to initWasm()
      // failed" — keep every error to report the original root cause.
      attemptErrors.push(
        `[${attempt.backend}] ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
  }

  throw new Error(
    `Failed to initialize Real-ESRGAN session. Attempts: ${attemptErrors.join(' | ')}`
  );
}

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function releaseCanvas(canvas: HTMLCanvasElement | null): void {
  if (canvas) {
    canvas.width = 0;
    canvas.height = 0;
  }
}

function yieldToUi(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function hasTransparency(imageData: ImageData): boolean {
  const { data } = imageData;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 255) return true;
  }
  return false;
}

/**
 * Fill fully-transparent pixels' RGB with the average of nearby opaque
 * neighbors (flood inward) so the model never sees black-fringe halos.
 * Alpha channel itself is untouched.
 */
function bleedRgbIntoTransparentAreas(imageData: ImageData): void {
  const { data, width, height } = imageData;
  const visited = new Uint8Array(width * height);

  // Seed with opaque pixels; every transparent pixel starts unvisited.
  const queue: number[] = [];
  for (let i = 0; i < width * height; i++) {
    if (data[i * 4 + 3] > 0) visited[i] = 1;
    else queue.push(i);
  }

  // Multi-pass inward diffusion: each pass spreads opaque RGB one pixel into
  // transparent space. Newly filled pixels only become sources on the NEXT
  // pass (uniform visited update) so a single pass never sweeps sideways.
  let remaining = queue.length;
  let pass = 0;
  while (remaining > 0 && pass < 64) {
    const nextQueue: number[] = [];
    const filled: number[] = [];
    for (const idx of queue) {
      const x = idx % width;
      const y = (idx / width) | 0;
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue; // never average the pixel itself
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          const nIdx = ny * width + nx;
          if (!visited[nIdx]) continue; // only average visited (opaque/filled) pixels
          const p = nIdx * 4;
          r += data[p];
          g += data[p + 1];
          b += data[p + 2];
          n++;
        }
      }
      if (n > 0) {
        const p = idx * 4;
        data[p] = Math.round(r / n);
        data[p + 1] = Math.round(g / n);
        data[p + 2] = Math.round(b / n);
        filled.push(idx);
      } else {
        nextQueue.push(idx);
      }
    }
    // Uniform visited update after the pass completes.
    for (const idx of filled) visited[idx] = 1;
    remaining = nextQueue.length;
    queue.length = 0;
    queue.push(...nextQueue);
    pass++;
  }
}

function getContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Failed to acquire 2D canvas context');
  return ctx;
}

async function inferTile(
  ort: OrtModule,
  loaded: LoadedSession,
  rgba: Uint8ClampedArray,
  tileW: number,
  tileH: number
): Promise<Uint8ClampedArray<ArrayBuffer>> {
  const pixels = tileW * tileH;
  const planar = new Float32Array(3 * pixels);
  const rChannel = planar.subarray(0, pixels);
  const gChannel = planar.subarray(pixels, 2 * pixels);
  const bChannel = planar.subarray(2 * pixels, 3 * pixels);

  for (let i = 0; i < pixels; i++) {
    const p = i << 2;
    rChannel[i] = rgba[p] / 255;
    gChannel[i] = rgba[p + 1] / 255;
    bChannel[i] = rgba[p + 2] / 255;
  }

  const inputTensor = new ort.Tensor('float32', planar, [1, 3, tileH, tileW]);
  let output: import('onnxruntime-web/webgpu').Tensor | undefined;
  try {
    const results = await loaded.session.run({
      [loaded.inputName]: inputTensor,
    });
    output = results[loaded.outputName];
    const [outN, outC, outH, outW] = output.dims as number[];
    void outN;
    void outC;

    const outPixels = outH * outW;
    const outData = output.data as Float32Array;
    const outRgba = new Uint8ClampedArray(new ArrayBuffer(outPixels * 4));

    for (let i = 0; i < outPixels; i++) {
      const r = outData[i];
      const g = outData[outPixels + i];
      const b = outData[2 * outPixels + i];
      const p = i << 2;
      outRgba[p] = Math.max(0, Math.min(255, r * 255));
      outRgba[p + 1] = Math.max(0, Math.min(255, g * 255));
      outRgba[p + 2] = Math.max(0, Math.min(255, b * 255));
      outRgba[p + 3] = 255;
    }

    return outRgba;
  } finally {
    // Dispose BOTH tensors — on WebGPU each holds GPU memory until released,
    // and multi-tile / batch runs would otherwise accumulate allocations.
    inputTensor.dispose?.();
    output?.dispose?.();
  }
}

/**
 * Run Real-ESRGAN over the source canvas with overlap tiling, then pica-resize
 * the 4x AI result to the exact target size when it differs.
 */
export async function upscaleWithAi(
  input: AiUpscaleInput,
  options: AiEngineOptions
): Promise<AiUpscaleOutput> {
  const { source, targetWidth, targetHeight } = input;
  const { onProgress, signal } = options;

  const loaded = await ensureAiSession(onProgress, signal);
  const ort = await loadOrt();
  const backend = loaded.backend;
  const tileSize = backend === 'webgpu' ? WEBGPU_TILE_SIZE : WASM_TILE_SIZE;

  const srcW = source.width;
  const srcH = source.height;

  onProgress?.('decoding', 20, { backend });
  if (signal?.aborted) throw new UpscaleCancelledError();

  const srcCtx = getContext(source);
  const srcImageData = srcCtx.getImageData(0, 0, srcW, srcH);
  const transparent = hasTransparency(srcImageData);

  if (transparent) {
    bleedRgbIntoTransparentAreas(srcImageData);
    srcCtx.putImageData(srcImageData, 0, 0);
  }

  // ---- Tiled 4x inference into a 4x canvas ----
  const bigCanvas = makeCanvas(srcW * AI_NATIVE_SCALE, srcH * AI_NATIVE_SCALE);
  const bigCtx = getContext(bigCanvas);
  const tiles = computeTiles(srcW, srcH, tileSize, TILE_PAD, AI_NATIVE_SCALE);
  const totalTiles = tiles.length;

  // Declared outside the try so the finally block can inspect it safely.
  let resultCanvas: HTMLCanvasElement = bigCanvas;

  try {
    for (let i = 0; i < totalTiles; i++) {
      if (signal?.aborted) throw new UpscaleCancelledError();
      const tile = tiles[i];

      const tileCanvas = makeCanvas(tile.inW, tile.inH);
      try {
        const tileCtx = getContext(tileCanvas);
        tileCtx.drawImage(
          source,
          tile.inX,
          tile.inY,
          tile.inW,
          tile.inH,
          0,
          0,
          tile.inW,
          tile.inH
        );
        const tileData = tileCtx.getImageData(0, 0, tile.inW, tile.inH);

        const outRgba = await inferTile(
          ort,
          loaded,
          tileData.data,
          tile.inW,
          tile.inH
        );

        const outCanvas = makeCanvas(tile.outW, tile.outH);
        try {
          outCanvas
            .getContext('2d')!
            .putImageData(
              new ImageData(outRgba, tile.outW, tile.outH),
              0,
              0
            );

          // Blit exactly this tile's core (non-overlap) region — tiles were
          // planned so the cores cover the output canvas exactly once.
          bigCtx.drawImage(
            outCanvas,
            tile.cropX,
            tile.cropY,
            tile.coreW,
            tile.coreH,
            tile.outX + tile.cropX,
            tile.outY + tile.cropY,
            tile.coreW,
            tile.coreH
          );
        } finally {
          releaseCanvas(outCanvas);
        }
      } finally {
        releaseCanvas(tileCanvas);
      }

      onProgress?.(
        'upscaling',
        20 + Math.round(((i + 1) / totalTiles) * 60),
        { tileIndex: i + 1, totalTiles, backend }
      );
      // Yield to keep the page responsive & allow cancel to be observed.
      await yieldToUi();
    }

    // ---- Alpha channel handling for transparent sources ----
    if (transparent) {
      onProgress?.('resizing', 84, { backend });
      const alphaCanvas = makeCanvas(srcW, srcH);
      let alphaReleased = false;
      try {
        const alphaCtx = getContext(alphaCanvas);
        const alphaImg = alphaCtx.createImageData(srcW, srcH);
        for (let i = 0; i < srcW * srcH; i++) {
          alphaImg.data[i * 4 + 3] = srcImageData.data[i * 4 + 3];
        }
        alphaCtx.putImageData(alphaImg, 0, 0);

        const bigAlpha = await resizeCanvasWithPica(
          alphaCanvas,
          srcW * AI_NATIVE_SCALE,
          srcH * AI_NATIVE_SCALE
        );
        alphaReleased = true;

        const bigAlphaCtx = getContext(bigAlpha);
        const alphaData = bigAlphaCtx.getImageData(
          0,
          0,
          srcW * AI_NATIVE_SCALE,
          srcH * AI_NATIVE_SCALE
        );
        const resultCtx = getContext(resultCanvas);
        const rgbData = resultCtx.getImageData(
          0,
          0,
          srcW * AI_NATIVE_SCALE,
          srcH * AI_NATIVE_SCALE
        );
        for (let i = 0; i < srcW * srcH * AI_NATIVE_SCALE * AI_NATIVE_SCALE; i++) {
          rgbData.data[i * 4 + 3] = alphaData.data[i * 4 + 3];
        }
        resultCtx.putImageData(rgbData, 0, 0);
        releaseCanvas(bigAlpha);
      } finally {
        releaseCanvas(alphaCanvas);
        void alphaReleased;
      }
    }

    // ---- Exact target resize (2x / hd / 4k / capped) ----
    if (
      resultCanvas.width === targetWidth &&
      resultCanvas.height === targetHeight
    ) {
      return { canvas: resultCanvas, backend };
    }

    onProgress?.('resizing', 88, { backend });
    const resized = await resizeCanvasWithPica(
      resultCanvas,
      targetWidth,
      targetHeight
    );
    if (resultCanvas !== bigCanvas) {
      releaseCanvas(resultCanvas);
    }
    resultCanvas = resized;

    return { canvas: resultCanvas, backend };
  } finally {
    if (bigCanvas !== resultCanvas) {
      releaseCanvas(bigCanvas);
    }
  }
}
