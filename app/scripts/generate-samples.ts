/**
 * Generate the 6 showcase before/after sample pairs.
 *
 * Pipeline per sample:
 * 1. Source master (1280px photo) -> center-crop to 4:3 -> downscale to 320x240
 *    with mild blur + JPEG (quality ~78) as `*-before.jpg`;
 * 2. Run the REAL `/public/models/realesrgan/model.onnx` (WASM EP, in Node)
 *    over the 320x240 before image -> 1280x960 `*-after.webp` (q ~82).
 *
 * The `text` master is rendered from scripts/text-sample.html via headless
 * Chrome. Photo masters were downloaded from Unsplash (CC0-equivalent license)
 * / NYPL public domain via Unsplash (see samples.ts license fields).
 *
 * Usage: node --import tsx scripts/generate-samples.ts
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

import ort from 'onnxruntime-web/webgpu';

const CHROME_PATH =
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const APP_ROOT = path.resolve(import.meta.dirname, '..');
const SAMPLES_DIR = path.join(APP_ROOT, 'public/samples');
const MODEL_PATH = path.join(APP_ROOT, 'public/models/realesrgan/model.onnx');
const SRC_DIR = '/tmp/upscaler-src';

const BEFORE_W = 320;
const BEFORE_H = 240;
const MASTER_W = 1280;
const MASTER_H = 960;
const AI_SCALE = 4;

// ORT in Node resolves its ESM glue from `wasmPaths`; the full wasm set
// (incl. the 27MB asyncify build) lives in /tmp and is NOT shipped publicly.
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = 'file:///tmp/ort-node/';

// ---------- Minimal PNG codec (RGB, filters 0/1/3/4) ----------

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

interface RawImage {
  data: Uint8ClampedArray; // RGB
  width: number;
  height: number;
}

function decodePngRgb(filePath: string): RawImage {
  const buf = fs.readFileSync(filePath);
  if (!buf.subarray(0, 8).equals(PNG_SIG)) {
    throw new Error(`Invalid PNG signature: ${filePath}`);
  }

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idat: Buffer[] = [];

  let offset = 8;
  while (offset < buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const data = buf.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(
      `Unsupported PNG (bitDepth=${bitDepth}, colorType=${colorType}): ${filePath}`
    );
  }

  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const recon = new Uint8Array(height * stride);

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const srcRow = y * (stride + 1) + 1;
    const dstRow = y * stride;
    for (let x = 0; x < stride; x++) {
      const val = raw[srcRow + x];
      const a = x >= bpp ? recon[dstRow + x - bpp] : 0;
      const b = y > 0 ? recon[dstRow - stride + x] : 0;
      const c = y > 0 && x >= bpp ? recon[dstRow - stride + x - bpp] : 0;
      let out = val;
      if (filter === 1) out = (val + a) & 0xff;
      else if (filter === 2) out = (val + b) & 0xff;
      else if (filter === 3) out = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) out = (val + paeth(a, b, c)) & 0xff;
      recon[dstRow + x] = out;
    }
  }

  const rgb = new Uint8ClampedArray(width * height * 3);
  if (bpp === 3) {
    rgb.set(recon);
  } else {
    for (let i = 0, j = 0; i < recon.length; i += 4, j += 3) {
      rgb[j] = recon[i];
      rgb[j + 1] = recon[i + 1];
      rgb[j + 2] = recon[i + 2];
    }
  }
  return { data: rgb, width, height };
}

function encodePngRgb(img: RawImage): Buffer {
  const { width, height, data } = img;
  const bpp = 3;
  const stride = width * bpp;
  const filtered = Buffer.alloc(height * (stride + 1));
  let curRow = Buffer.allocUnsafe(stride);
  let prevRow = Buffer.alloc(stride); // zero-filled row 0 "previous"

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sIdx = (y * width + x) * 3;
      curRow[x * 3] = data[sIdx];
      curRow[x * 3 + 1] = data[sIdx + 1];
      curRow[x * 3 + 2] = data[sIdx + 2];
    }

    const outRow = y * (stride + 1);
    filtered[outRow] = 4; // Paeth
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? curRow[i - bpp] : 0;
      const b = y > 0 ? prevRow[i] : 0;
      const c = y > 0 && i >= bpp ? prevRow[i - bpp] : 0;
      filtered[outRow + 1 + i] = (curRow[i] - paeth(a, b, c)) & 0xff;
    }
    // Swap references (no copy): prevRow becomes the row just filtered.
    const t = prevRow;
    prevRow = curRow;
    curRow = t;
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2; // RGB
  const compressed = zlib.deflateSync(filtered, { level: 9 });
  return Buffer.concat([
    PNG_SIG,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- JPEG encode via sips (my hand-rolled encoder proved fragile) ----------

function encodeJpegViaSips(img: RawImage, tmpDir: string, id: string): Buffer {
  const pngPath = path.join(tmpDir, `${id}-enc.png`);
  const jpgPath = path.join(tmpDir, `${id}-enc.jpg`);
  fs.writeFileSync(pngPath, encodePngRgb(img));
  execFileSync(
    'sips',
    ['-s', 'format', 'jpeg', '-s', 'formatOptions', '78', pngPath, '--out', jpgPath],
    { stdio: 'pipe' }
  );
  return fs.readFileSync(jpgPath);
}

// ---------- Bilinear resize (RGB) ----------

function resizeBilinear(
  src: RawImage,
  dstW: number,
  dstH: number
): RawImage {
  const out = new Uint8ClampedArray(dstW * dstH * 3);
  for (let y = 0; y < dstH; y++) {
    const sy = ((y + 0.5) * src.height) / dstH - 0.5;
    const y0 = Math.max(0, Math.min(src.height - 1, Math.floor(sy)));
    const y1 = Math.max(0, Math.min(src.height - 1, y0 + 1));
    const fy = Math.max(0, Math.min(1, sy - y0));
    for (let x = 0; x < dstW; x++) {
      const sx = ((x + 0.5) * src.width) / dstW - 0.5;
      const x0 = Math.max(0, Math.min(src.width - 1, Math.floor(sx)));
      const x1 = Math.max(0, Math.min(src.width - 1, x0 + 1));
      const fx = Math.max(0, Math.min(1, sx - x0));

      const i00 = (y0 * src.width + x0) * 3;
      const i10 = (y0 * src.width + x1) * 3;
      const i01 = (y1 * src.width + x0) * 3;
      const i11 = (y1 * src.width + x1) * 3;
      const dIdx = (y * dstW + x) * 3;

      for (let c = 0; c < 3; c++) {
        const top = src.data[i00 + c] * (1 - fx) + src.data[i10 + c] * fx;
        const bot = src.data[i01 + c] * (1 - fx) + src.data[i11 + c] * fx;
        out[dIdx + c] = Math.round(top * (1 - fy) + bot * fy);
      }
    }
  }
  return { data: out, width: dstW, height: dstH };
}

// ---------- Center-crop to 4:3 ----------

function cropTo43(src: RawImage): RawImage {
  const targetRatio = 4 / 3;
  const srcRatio = src.width / src.height;
  let cropW = src.width;
  let cropH = src.height;
  if (srcRatio > targetRatio) {
    cropW = Math.round(src.height * targetRatio);
  } else {
    cropH = Math.round(src.width / targetRatio);
  }
  const x0 = Math.floor((src.width - cropW) / 2);
  const y0 = Math.floor((src.height - cropH) / 2);

  const out = new Uint8ClampedArray(cropW * cropH * 3);
  for (let y = 0; y < cropH; y++) {
    for (let x = 0; x < cropW; x++) {
      const sIdx = ((y0 + y) * src.width + x0 + x) * 3;
      const dIdx = (y * cropW + x) * 3;
      out[dIdx] = src.data[sIdx];
      out[dIdx + 1] = src.data[sIdx + 1];
      out[dIdx + 2] = src.data[sIdx + 2];
    }
  }
  return { data: out, width: cropW, height: cropH };
}

// ---------- JPEG decode via Chrome (headless screenshot of canvas) ----------

function decodeJpegWithChrome(
  filePath: string,
  tmpDir: string
): RawImage {
  // Render the JPEG in Chrome and grab pixels via canvas dump
  const htmlPath = path.join(tmpDir, `decode-${path.basename(filePath)}.html`);
  const imgTag = `<img id="i" src="file://${filePath}" onload="window.__ready=true">`;
  const html = `<!doctype html><html><head><style>*{margin:0;padding:0}</style></head><body>${imgTag}</body></html>`;
  fs.writeFileSync(htmlPath, html, 'utf8');

  // Chrome headless cannot easily dump canvas; instead use its ability to
  // screenshot at exact size. First get natural dimensions with sips.
  const dims = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', filePath], {
    encoding: 'utf8',
  });
  const wMatch = dims.match(/pixelWidth:\s*(\d+)/);
  const hMatch = dims.match(/pixelHeight:\s*(\d+)/);
  if (!wMatch || !hMatch) throw new Error(`Cannot read dims of ${filePath}`);
  const width = parseInt(wMatch[1], 10);
  const height = parseInt(hMatch[1], 10);

  const pngPath = path.join(tmpDir, `decode-${path.basename(filePath)}.png`);
  execFileSync(
    'sips',
    ['-s', 'format', 'png', filePath, '--out', pngPath],
    { stdio: 'pipe' }
  );

  return { ...decodePngRgb(pngPath), width, height };
}

// ---------- Real-ESRGAN inference (model.onnx, WASM EP) ----------

async function realesrganUpscale(
  session: ort.InferenceSession,
  src: RawImage
): Promise<RawImage> {
  const { width, height, data } = src;
  const pixels = width * height;
  const planar = new Float32Array(3 * pixels);
  const rC = planar.subarray(0, pixels);
  const gC = planar.subarray(pixels, 2 * pixels);
  const bC = planar.subarray(2 * pixels, 3 * pixels);

  for (let i = 0; i < pixels; i++) {
    rC[i] = data[i * 3] / 255;
    gC[i] = data[i * 3 + 1] / 255;
    bC[i] = data[i * 3 + 2] / 255;
  }

  const input = new ort.Tensor('float32', planar, [1, 3, height, width]);
  const results = await session.run({ input });
  const output = results.output;
  const [outN, outC, outH, outW] = output.dims as number[];
  void outN;
  void outC;

  const outPixels = outH * outW;
  const outData = output.data as Float32Array;
  const rgb = new Uint8ClampedArray(outPixels * 3);
  for (let i = 0; i < outPixels; i++) {
    rgb[i * 3] = Math.max(0, Math.min(255, outData[i] * 255));
    rgb[i * 3 + 1] = Math.max(0, Math.min(255, outData[outPixels + i] * 255));
    rgb[i * 3 + 2] = Math.max(0, Math.min(255, outData[2 * outPixels + i] * 255));
  }
  return { data: rgb, width: outW, height: outH };
}

// ---------- text master via headless Chrome ----------

function renderTextMaster(tmpDir: string): RawImage {
  const htmlPath = path.join(APP_ROOT, 'scripts/text-sample.html');
  const pngPath = path.join(tmpDir, 'text-master.png');
  execFileSync(
    CHROME_PATH,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      '--window-size=1280,960',
      `--screenshot=${pngPath}`,
      `file://${htmlPath}`,
    ],
    { stdio: 'pipe' }
  );
  return decodePngRgb(pngPath);
}

// ---------- Main ----------

interface SampleDef {
  id: string;
  srcFile?: string;
  isText?: boolean;
  /** Optional fixed crop rect [x0, y0, w, h] in source pixels (w:h = 4:3). */
  crop?: [number, number, number, number];
}

const SAMPLES: SampleDef[] = [
  { id: 'general', srcFile: 'general-src.jpg' },
  { id: 'portrait', srcFile: 'portrait-src.jpg', crop: [340, 160, 560, 420] },
  { id: 'product', srcFile: 'product-src.jpg' },
  { id: 'scenery', srcFile: 'scenery-src.jpg' },
  { id: 'artwork', srcFile: 'artwork-src.jpg' },
  { id: 'text', isText: true },
];

function cropRect(src: RawImage, rect: [number, number, number, number]): RawImage {
  const [x0, y0, w, h] = rect;
  const out = new Uint8ClampedArray(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sx = Math.min(src.width - 1, x0 + x);
      const sy = Math.min(src.height - 1, y0 + y);
      const sIdx = (sy * src.width + sx) * 3;
      const dIdx = (y * w + x) * 3;
      out[dIdx] = src.data[sIdx];
      out[dIdx + 1] = src.data[sIdx + 1];
      out[dIdx + 2] = src.data[sIdx + 2];
    }
  }
  return { data: out, width: w, height: h };
}

async function main() {
  // Only regenerate the sample ids passed as CLI args (default: all).
  const onlyIds = process.argv.slice(2);
  const samples = onlyIds.length
    ? SAMPLES.filter((s) => onlyIds.includes(s.id))
    : SAMPLES;
  if (samples.length === 0) {
    throw new Error(`No matching samples for args: ${onlyIds.join(', ')}`);
  }

  fs.mkdirSync(SAMPLES_DIR, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'upscaler-gen-'));

  const modelBuf = fs.readFileSync(MODEL_PATH);
  const session = await ort.InferenceSession.create(new Uint8Array(modelBuf), {
    executionProviders: ['wasm'],
  });
  console.log(
    `Loaded model.onnx (inputs: ${session.inputNames}, outputs: ${session.outputNames})`
  );

  for (const sample of samples) {
    const t0 = performance.now();

    // 1. Load master (photo / chrome-rendered)
    let master: RawImage;
    if (sample.isText) {
      master = renderTextMaster(tmpDir);
    } else {
      master = decodeJpegWithChrome(
        path.join(SRC_DIR, sample.srcFile!),
        tmpDir
      );
    }

    // 2. Fixed crop (e.g. portrait head-and-shoulders) or center-crop to 4:3,
    //    then downscale to 320x240
    const cropped = sample.crop ? cropRect(master, sample.crop) : cropTo43(master);
    const before = resizeBilinear(cropped, BEFORE_W, BEFORE_H);

    // Add mild blur to simulate realistic low-res softness
    const blurred = resizeBilinear(before, BEFORE_W * 2, BEFORE_H * 2);
    const soft = resizeBilinear(blurred, BEFORE_W, BEFORE_H);

    const beforeJpg = encodeJpegViaSips(soft, tmpDir, sample.id);
    const beforePath = path.join(SAMPLES_DIR, `${sample.id}-before.jpg`);
    fs.writeFileSync(beforePath, beforeJpg);

    // 3. Real AI 4x upscale via model.onnx
    const after = await realesrganUpscale(session, soft);
    if (
      after.width !== BEFORE_W * AI_SCALE ||
      after.height !== BEFORE_H * AI_SCALE
    ) {
      throw new Error(
        `Unexpected AI output ${after.width}x${after.height} for ${sample.id}`
      );
    }

    // 4. Encode high-quality WebP via sips
    const afterPng = encodePngRgb(after);
    const tmpPng = path.join(tmpDir, `${sample.id}-after.png`);
    fs.writeFileSync(tmpPng, afterPng);
    const afterPath = path.join(SAMPLES_DIR, `${sample.id}-after.webp`);
    execFileSync(
      'cwebp',
      ['-q', '82', '-quiet', tmpPng, '-o', afterPath],
      { stdio: 'pipe' }
    );

    const elapsed = Math.round(performance.now() - t0);
    console.log(
      `[${sample.id}] ${BEFORE_W}x${BEFORE_H} -> ${after.width}x${after.height} ` +
        `(Real-ESRGAN model.onnx) in ${elapsed}ms | ` +
        `before=${(beforeJpg.length / 1024).toFixed(1)}KB ` +
        `after=${(fs.statSync(afterPath).size / 1024).toFixed(1)}KB`
    );
  }

  fs.rmSync(tmpDir, { recursive: true, force: true });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
