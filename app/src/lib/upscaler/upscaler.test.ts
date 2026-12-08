import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

import { computeTargetDimensions } from './dimensions';
import {
  buildOutputFilename,
  createBatchZip,
  formatFileSize,
  validateImageFile,
} from './engine';
import { SHOWCASE_SAMPLES } from './samples';
import { computeTiles } from './tiling';
import {
  MAX_FILE_SIZE_BYTES,
  MAX_OUTPUT_EDGE,
  MAX_OUTPUT_PIXELS,
} from './types';

describe('computeTargetDimensions', () => {
  it('computes 2x and 4x correctly', () => {
    const r2 = computeTargetDimensions(300, 225, '2x');
    assert.deepEqual(r2, {
      width: 600,
      height: 450,
      capped: false,
      capReason: undefined,
      alreadyTargetOrLarger: false,
    });

    const r4 = computeTargetDimensions(300, 225, '4x');
    assert.deepEqual(r4, {
      width: 1200,
      height: 900,
      capped: false,
      capReason: undefined,
      alreadyTargetOrLarger: false,
    });
  });

  it('scales hd/4k from the long edge and flags already-large inputs', () => {
    const hd = computeTargetDimensions(960, 540, 'hd');
    assert.equal(hd.width, 1920);
    assert.equal(hd.height, 1080);
    assert.equal(hd.alreadyTargetOrLarger, false);

    const hdAlready = computeTargetDimensions(2400, 1600, 'hd');
    assert.equal(hdAlready.width, 2400);
    assert.equal(hdAlready.height, 1600);
    assert.equal(hdAlready.alreadyTargetOrLarger, true);

    const uhd = computeTargetDimensions(1200, 900, '4k');
    assert.equal(uhd.width, 3840);
    assert.equal(uhd.height, 2880);
    assert.equal(uhd.alreadyTargetOrLarger, false);

    const uhdAlready = computeTargetDimensions(4000, 3000, '4k');
    assert.equal(uhdAlready.width, 4000);
    assert.equal(uhdAlready.height, 3000);
    assert.equal(uhdAlready.alreadyTargetOrLarger, true);
  });

  it('caps output at MAX_OUTPUT_EDGE proportionally', () => {
    const wide = computeTargetDimensions(3000, 1000, '4x');
    assert.equal(wide.capped, true);
    assert.equal(wide.capReason, 'max_edge');
    assert.ok(wide.width <= MAX_OUTPUT_EDGE);
    assert.ok(wide.height <= MAX_OUTPUT_EDGE);
    // Aspect ratio preserved within rounding
    assert.ok(Math.abs(wide.width / wide.height - 3) < 0.01);
  });

  it('caps output at MAX_OUTPUT_PIXELS proportionally', () => {
    const square = computeTargetDimensions(2000, 2000, '4x');
    assert.equal(square.capped, true);
    assert.equal(square.capReason, 'max_pixels');
    assert.ok(square.width * square.height <= MAX_OUTPUT_PIXELS);
    assert.ok(square.width >= 1 && square.height >= 1);
  });
});

describe('computeTiles', () => {
  it('returns a single tile for images smaller than the tile size', () => {
    const tiles = computeTiles(100, 80, 192, 16, 4);
    assert.equal(tiles.length, 1);
    const t = tiles[0];
    assert.equal(t.inX, 0);
    assert.equal(t.inY, 0);
    assert.equal(t.inW, 100);
    assert.equal(t.inH, 80);
    // Output placement covers the whole 4x canvas
    assert.equal(t.outX, 0);
    assert.equal(t.outY, 0);
    assert.equal(t.outW, 400);
    assert.equal(t.outH, 320);
    assert.equal(t.cropX, 0);
    assert.equal(t.cropY, 0);
  });

  it('tiles non-divisible sizes with overlap and clamped edges', () => {
    const tileSize = 128;
    const pad = 16;
    const step = tileSize - pad;
    const scaleFactor = 4;
    const width = 300;
    const height = 200;
    const tiles = computeTiles(width, height, tileSize, pad, scaleFactor);

    // Expected grid: ceil((300-16)/112) = 3 cols, ceil((200-16)/112) = 2 rows
    assert.equal(tiles.length, 6);

    for (const t of tiles) {
      // Input crop always inside bounds
      assert.ok(t.inX >= 0 && t.inY >= 0);
      assert.ok(t.inX + t.inW <= width);
      assert.ok(t.inY + t.inH <= height);
      // Output placement derived from input crop by scale factor
      assert.equal(t.outX, t.inX * scaleFactor);
      assert.equal(t.outY, t.inY * scaleFactor);
      assert.equal(t.outW, t.inW * scaleFactor);
      assert.equal(t.outH, t.inH * scaleFactor);
      // Core region offset matches padding on interior edges
      assert.ok(t.cropX >= 0 && t.cropY >= 0);
      // Core region stays inside the tile's padded result
      assert.ok(t.cropX + t.coreW <= t.outW);
      assert.ok(t.cropY + t.coreH <= t.outH);
      // Exact core size formula (grid origin = padded crop + crop offset)
      const gridX = t.inX + t.cropX / scaleFactor;
      const gridY = t.inY + t.cropY / scaleFactor;
      assert.equal(
        t.coreW,
        (Math.min(width, gridX + step) - gridX) * scaleFactor
      );
      assert.equal(
        t.coreH,
        (Math.min(height, gridY + step) - gridY) * scaleFactor
      );
    }

    // Every output pixel is covered by exactly one tile's core region
    const outW = width * scaleFactor;
    const outH = height * scaleFactor;
    const covered = new Uint8Array(outW * outH);
    for (const t of tiles) {
      const coreX = t.outX + t.cropX;
      const coreY = t.outY + t.cropY;
      assert.ok(coreX >= 0 && coreY >= 0);
      assert.ok(coreX + t.coreW <= outW, 'core must not exceed output width');
      assert.ok(coreY + t.coreH <= outH, 'core must not exceed output height');
      for (let y = coreY; y < coreY + t.coreH; y++) {
        for (let x = coreX; x < coreX + t.coreW; x++) {
          covered[y * outW + x] += 1;
        }
      }
    }
    let once = 0;
    let more = 0;
    let zero = 0;
    for (let i = 0; i < covered.length; i++) {
      if (covered[i] === 1) once++;
      else if (covered[i] === 0) zero++;
      else more++;
    }
    assert.equal(zero, 0, 'no output pixel may be left uncovered');
    assert.equal(more, 0, 'no output pixel may be covered more than once');
    assert.equal(once, outW * outH, 'every output pixel covered exactly once');
  });

  it('returns no tiles for degenerate inputs', () => {
    assert.deepEqual(computeTiles(0, 100, 128, 16, 4), []);
    assert.deepEqual(computeTiles(100, 0, 128, 16, 4), []);
  });
});

describe('createBatchZip', () => {
  it('never overwrites entries when filenames collide including pre-suffixed names', async () => {
    const items = [
      { filename: 'photo.png', blob: new Blob([new Uint8Array([1])]) },
      { filename: 'photo-2.png', blob: new Blob([new Uint8Array([2])]) },
      { filename: 'photo.png', blob: new Blob([new Uint8Array([3])]) },
      { filename: 'photo.png', blob: new Blob([new Uint8Array([4])]) },
    ];

    const zip = await createBatchZip(items);

    // Read back via JSZip (dynamic import keeps test self-contained)
    const JSZip = (await import('jszip')).default;
    const loaded = await JSZip.loadAsync(zip);
    const names = Object.keys(loaded.files).sort();
    assert.deepEqual(names, [
      'photo-2.png',
      'photo-3.png',
      'photo-4.png',
      'photo.png',
    ]);

    // Verify each entry retains its unique content
    const content1 = await loaded.files['photo.png'].async('uint8array');
    const content3 = await loaded.files['photo-3.png'].async('uint8array');
    assert.equal(content1[0], 1);
    assert.equal(content3[0], 3);
  });
});

describe('engine utilities', () => {
  it('formats file sizes cleanly', () => {
    assert.equal(formatFileSize(512), '512 B');
    assert.equal(formatFileSize(2048), '2.0 KB');
    assert.equal(formatFileSize(153600), '150 KB');
    assert.equal(formatFileSize(2 * 1024 * 1024), '2.00 MB');
  });

  it('builds sanitized output filenames', () => {
    assert.equal(
      buildOutputFilename('my photo (1).png', '4x', 'jpeg'),
      'my-photo-1-4x.jpg'
    );
    assert.equal(buildOutputFilename('banner.webp', '2x', 'png'), 'banner-2x.png');
    assert.equal(buildOutputFilename('noext', '4k', 'webp'), 'noext-4k.webp');
  });

  it('validates image file MIME type and size limits', () => {
    assert.deepEqual(validateImageFile({ type: 'image/png', size: 1024 }), {
      valid: true,
    });
    assert.deepEqual(validateImageFile({ type: 'image/heic', size: 1024 }), {
      valid: false,
      errorCode: 'unsupported_type',
    });
    assert.deepEqual(
      validateImageFile({ type: 'image/jpeg', size: MAX_FILE_SIZE_BYTES + 1 }),
      { valid: false, errorCode: 'file_too_large' }
    );
    assert.deepEqual(validateImageFile({ type: 'image/png', size: 0 }), {
      valid: false,
      errorCode: 'empty_file',
    });
  });
});

describe('Real-ESRGAN model assets', () => {
  it('ships both FP16 and FP32 ONNX weights with plausible sizes', () => {
    const modelDir = path.resolve(process.cwd(), 'public/models/realesrgan');

    const fp16 = path.join(modelDir, 'model_fp16.onnx');
    const fp32 = path.join(modelDir, 'model.onnx');
    const license = path.join(modelDir, 'LICENSE');

    for (const file of [fp16, fp32, license]) {
      assert.ok(fs.existsSync(file), `Missing model asset: ${file}`);
    }

    const fp16Size = fs.statSync(fp16).size;
    const fp32Size = fs.statSync(fp32).size;
    // ONNX magic bytes
    for (const file of [fp16, fp32]) {
      const header = fs.readFileSync(file).subarray(0, 4);
      assert.equal(header[0], 0x08, `Missing ONNX header in ${file}`);
    }
    // FP16 ~2.3MB, FP32 ~4.6MB — allow generous tolerance
    assert.ok(fp16Size > 1.5 * 1024 * 1024 && fp16Size < 3.5 * 1024 * 1024);
    assert.ok(fp32Size > 3 * 1024 * 1024 && fp32Size < 7 * 1024 * 1024);
    assert.ok(fp32Size > fp16Size, 'FP32 model should be larger than FP16');

    const licenseText = fs.readFileSync(license, 'utf8');
    assert.ok(licenseText.includes('BSD 3-Clause'));
  });

  it('keeps deleted handwritten algorithm files out of the tree', () => {
    const upscalerDir = path.resolve(process.cwd(), 'src/lib/upscaler');
    assert.equal(fs.existsSync(path.join(upscalerDir, 'algorithms.ts')), false);
    assert.equal(
      fs.existsSync(path.join(upscalerDir, 'upscale.worker.ts')),
      false
    );
  });
});

describe('SHOWCASE_SAMPLES assets', () => {
  it('has 6 samples with consistent metadata', () => {
    assert.equal(SHOWCASE_SAMPLES.length, 6);
    const ids = SHOWCASE_SAMPLES.map((s) => s.id);
    assert.deepEqual(ids, [
      'general',
      'portrait',
      'product',
      'scenery',
      'artwork',
      'text',
    ]);
    for (const sample of SHOWCASE_SAMPLES) {
      assert.equal(sample.engine, 'ai');
      assert.equal(sample.scale, '4x');
      assert.equal(sample.beforeWidth, 320);
      assert.equal(sample.beforeHeight, 240);
      assert.equal(sample.afterWidth, 1280);
      assert.equal(sample.afterHeight, 960);
      assert.ok(
        ['CC0', 'Public Domain', 'Original UI'].includes(sample.license)
      );
    }
  });

  it('verifies all 12 sample files exist with matching real dimensions', () => {
    const publicDir = path.resolve(process.cwd(), 'public');

    const readDims = (filePath: string): { w: number; h: number } => {
      const buf = fs.readFileSync(filePath);
      // JPEG SOF0/SOF2: scan for 0xFFC0/0xFFC2 marker
      if (buf[0] === 0xff && buf[1] === 0xd8) {
        let offset = 2;
        while (offset < buf.length - 8) {
          if (buf[offset] !== 0xff) {
            offset++;
            continue;
          }
          const marker = buf[offset + 1];
          if (marker === 0xc0 || marker === 0xc2) {
            return {
              h: buf.readUInt16BE(offset + 5),
              w: buf.readUInt16BE(offset + 7),
            };
          }
          const segLen = buf.readUInt16BE(offset + 2);
          offset += 2 + segLen;
        }
        throw new Error(`No SOF marker found in ${filePath}`);
      }
      // WebP RIFF: 'VP8 ' / 'VP8L' / 'VP8X'
      assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF');
      assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP');
      const chunk = buf.subarray(12, 16).toString('ascii');
      if (chunk === 'VP8X') {
        const w = 1 + buf.readUIntLE(24, 3);
        const h = 1 + buf.readUIntLE(27, 3);
        return { w, h };
      }
      if (chunk === 'VP8 ') {
        // VP8 bitstream: keyframe start code 9d 01 2a then 14-bit widths
        const o = 20 + 3 + 3; // RIFF header(12) + 'VP8 '(4) + size(4) = 20; sync 3 bytes + frame tag 3 bytes
        assert.equal(buf[o - 3], 0x9d);
        assert.equal(buf[o - 2], 0x01);
        assert.equal(buf[o - 1], 0x2a);
        const w = buf.readUInt16LE(o) & 0x3fff;
        const h = buf.readUInt16LE(o + 2) & 0x3fff;
        return { w, h };
      }
      throw new Error(`Unsupported WebP chunk '${chunk}' in ${filePath}`);
    };

    for (const sample of SHOWCASE_SAMPLES) {
      const beforePath = path.join(publicDir, sample.beforeSrc.replace(/^\//, ''));
      const afterPath = path.join(publicDir, sample.afterSrc.replace(/^\//, ''));
      assert.ok(fs.existsSync(beforePath), `Missing: ${beforePath}`);
      assert.ok(fs.existsSync(afterPath), `Missing: ${afterPath}`);

      const before = readDims(beforePath);
      assert.equal(before.w, sample.beforeWidth, `before width: ${sample.id}`);
      assert.equal(before.h, sample.beforeHeight, `before height: ${sample.id}`);

      const after = readDims(afterPath);
      assert.equal(after.w, sample.afterWidth, `after width: ${sample.id}`);
      assert.equal(after.h, sample.afterHeight, `after height: ${sample.id}`);
    }
  });

  it('keeps sample file sizes web-friendly', () => {
    const publicDir = path.resolve(process.cwd(), 'public');
    for (const sample of SHOWCASE_SAMPLES) {
      const afterPath = path.join(publicDir, sample.afterSrc.replace(/^\//, ''));
      const size = fs.statSync(afterPath).size;
      assert.ok(
        size < 400 * 1024,
        `${sample.id} after image too large: ${(size / 1024).toFixed(0)}KB`
      );
    }
  });
});
