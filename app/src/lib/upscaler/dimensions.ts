import {
  MAX_OUTPUT_EDGE,
  MAX_OUTPUT_PIXELS,
  type ScaleMode,
  type TargetDimensions,
} from './types';

const HD_LONG_EDGE = 1920;
const UHD_4K_LONG_EDGE = 3840;

function scaleProportionally(
  width: number,
  height: number,
  ratio: number
): [number, number] {
  const w = Math.max(1, Math.floor(width * ratio));
  const h = Math.max(1, Math.floor(height * ratio));
  return [w, h];
}

/**
 * Compute safe target dimensions for a given source size and scale mode.
 * Enforces MAX_OUTPUT_EDGE (8192px) and MAX_OUTPUT_PIXELS (33,554,432) proportionally.
 */
export function computeTargetDimensions(
  srcWidth: number,
  srcHeight: number,
  scale: ScaleMode
): TargetDimensions {
  const srcW = Math.max(1, Math.round(srcWidth));
  const srcH = Math.max(1, Math.round(srcHeight));
  const longEdge = Math.max(srcW, srcH);

  let targetW: number;
  let targetH: number;
  let alreadyTargetOrLarger = false;

  if (scale === '2x') {
    targetW = srcW * 2;
    targetH = srcH * 2;
  } else if (scale === '4x') {
    targetW = srcW * 4;
    targetH = srcH * 4;
  } else {
    const targetLongEdge = scale === 'hd' ? HD_LONG_EDGE : UHD_4K_LONG_EDGE;
    if (longEdge >= targetLongEdge) {
      alreadyTargetOrLarger = true;
      targetW = srcW;
      targetH = srcH;
    } else {
      const ratio = targetLongEdge / longEdge;
      [targetW, targetH] = scaleProportionally(srcW, srcH, ratio);
    }
  }

  let capped = false;
  let capReason: 'max_edge' | 'max_pixels' | undefined;

  const targetLongEdge = Math.max(targetW, targetH);
  if (targetLongEdge > MAX_OUTPUT_EDGE) {
    const ratio = MAX_OUTPUT_EDGE / targetLongEdge;
    [targetW, targetH] = scaleProportionally(targetW, targetH, ratio);
    capped = true;
    capReason = 'max_edge';
  }

  if (targetW * targetH > MAX_OUTPUT_PIXELS) {
    const ratio = Math.sqrt(MAX_OUTPUT_PIXELS / (targetW * targetH));
    [targetW, targetH] = scaleProportionally(targetW, targetH, ratio);
    capped = true;
    if (!capReason) capReason = 'max_pixels';
  }

  return {
    width: targetW,
    height: targetH,
    capped,
    capReason,
    alreadyTargetOrLarger,
  };
}
