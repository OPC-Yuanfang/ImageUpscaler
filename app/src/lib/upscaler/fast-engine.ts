import type picaDefault from 'pica';

import type { ExecutionBackend } from './types';

type PicaFactory = typeof picaDefault;
type PicaInstance = ReturnType<PicaFactory>;

let picaInstance: PicaInstance | null = null;

/**
 * Lazily load pica on first use. Dynamic import keeps the CJS bundle out of
 * the SSR pass and avoids module-top-level interop issues in Vite 8.
 */
async function getPica(): Promise<PicaInstance> {
  if (!picaInstance) {
    const mod = await import('pica');
    picaInstance = mod.default({ tile: 1024 });
  }
  return picaInstance;
}

export interface PicaResizeOptions {
  /** Unsharp mask settings; omit for pure high-quality resampling. */
  unsharpAmount?: number;
  unsharpRadius?: number;
  unsharpThreshold?: number;
}

/**
 * High-quality resize via pica (Lanczos-based, worker-accelerated).
 * With unsharp options -> Fast engine look; without -> pure resampling used
 * to scale the AI 4x result to exact target dimensions (Real-ESRGAN `--outscale` style).
 */
export async function resizeCanvasWithPica(
  source: HTMLCanvasElement,
  targetWidth: number,
  targetHeight: number,
  options?: PicaResizeOptions
): Promise<HTMLCanvasElement> {
  const target = document.createElement('canvas');
  target.width = targetWidth;
  target.height = targetHeight;

  const resizeOptions = options
    ? {
        unsharpAmount: options.unsharpAmount,
        unsharpRadius: options.unsharpRadius,
        unsharpThreshold: options.unsharpThreshold,
      }
    : undefined;

  await (await getPica()).resize(source, target, resizeOptions);

  return target;
}

/** Fast engine preset: pica Lanczos + moderate unsharp mask. */
export const FAST_UNSHARP = {
  unsharpAmount: 80,
  unsharpRadius: 0.6,
  unsharpThreshold: 2,
} as const;

export function backendLabel(backend: ExecutionBackend): string {
  if (backend === 'webgpu') return 'WebGPU';
  if (backend === 'wasm') return 'WASM';
  return 'Pica';
}
