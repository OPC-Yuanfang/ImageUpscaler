import type { Tile } from './types';

/**
 * Pure geometry: cover `width x height` with overlapping tiles.
 *
 * Each tile describes:
 * - `inX/inY/inW/inH`  the input crop (clamped to image bounds, includes the
 *   `pad` overlap on interior sides) fed to the model;
 * - `outX/outY/outW/outH` where the tile's padded 4x result lands in the
 *   output canvas (input crop scaled by `scaleFactor`);
 * - `cropX/cropY` the offset inside that padded result marking the start of
 *   the core (non-overlap) region this tile is responsible for;
 * - `coreW/coreH` the EXACT size of that core region:
 *   `(min(width, inX + step) - inX) * scaleFactor` (and the same for height),
 *   so concatenating every tile's core covers the whole output exactly once
 *   — no seams, no gaps, no repeated overwrites.
 */
export function computeTiles(
  width: number,
  height: number,
  tileSize: number,
  pad: number,
  scaleFactor: number
): Tile[] {
  const tiles: Tile[] = [];
  if (width < 1 || height < 1 || tileSize < 1 || scaleFactor < 1) {
    return tiles;
  }

  const safePad = Math.max(0, Math.min(pad, tileSize - 1));
  const step = tileSize - safePad;

  for (let inY = 0; inY < height; inY += step) {
    for (let inX = 0; inX < width; inX += step) {
      // Input crop with padding, clamped to image bounds
      const inX0 = Math.max(0, inX - safePad);
      const inY0 = Math.max(0, inY - safePad);
      const inX1 = Math.min(width, inX + step + safePad);
      const inY1 = Math.min(height, inY + step + safePad);
      const inW = inX1 - inX0;
      const inH = inY1 - inY0;

      // Where this tile's upscaled result sits in the output canvas
      const outX = inX0 * scaleFactor;
      const outY = inY0 * scaleFactor;
      const outW = inW * scaleFactor;
      const outH = inH * scaleFactor;

      // Offset of the core (non-overlap) region inside the tile result
      const cropX = (inX - inX0) * scaleFactor;
      const cropY = (inY - inY0) * scaleFactor;

      // Exact core size: this tile's responsibility area in output pixels
      const coreW = (Math.min(width, inX + step) - inX) * scaleFactor;
      const coreH = (Math.min(height, inY + step) - inY) * scaleFactor;

      tiles.push({
        inX: inX0,
        inY: inY0,
        inW,
        inH,
        outX,
        outY,
        outW,
        outH,
        cropX,
        cropY,
        coreW,
        coreH,
      });
    }
  }

  return tiles;
}
