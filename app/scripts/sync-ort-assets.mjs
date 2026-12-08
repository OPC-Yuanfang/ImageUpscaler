/**
 * Sync onnxruntime-web runtime assets referenced by `ort.env.wasm.wasmPaths`.
 *
 * In onnxruntime-web 1.31 the `onnxruntime-web/webgpu` bundle initializes
 * BOTH execution providers (webgpu + wasm) through the ESM glue
 * `ort-wasm-simd-threaded.asyncify.mjs`, which ORT imports from the path
 * configured in `wasmPaths.mjs` (see src/lib/upscaler/ai-engine.ts).
 *
 * Only this 52 KB glue is copied into `public/ort/`. The big
 * `ort-wasm-simd-threaded.asyncify.wasm` binary (~27 MB) exceeds the 25 MiB
 * Cloudflare Workers per-file static asset limit and is instead loaded from
 * the version-pinned jsDelivr CDN.
 *
 * Usage: node scripts/sync-ort-assets.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, '..');
const distDir = path.resolve(appRoot, 'node_modules/onnxruntime-web/dist');
const outDir = path.resolve(appRoot, 'public/ort');

const REQUIRED_FILES = ['ort-wasm-simd-threaded.asyncify.mjs'];

const CLOUDFLARE_ASSET_LIMIT = 24 * 1024 * 1024; // stay safely under 25 MiB

fs.mkdirSync(outDir, { recursive: true });

for (const entry of fs.readdirSync(outDir)) {
  if (!REQUIRED_FILES.includes(entry)) {
    fs.rmSync(path.join(outDir, entry), { force: true });
  }
}

let totalBytes = 0;
for (const entry of REQUIRED_FILES) {
  const src = path.join(distDir, entry);
  const stat = fs.statSync(src);
  if (stat.size >= CLOUDFLARE_ASSET_LIMIT) {
    throw new Error(
      `${entry} is ${(stat.size / 1024 / 1024).toFixed(1)} MB — over the ` +
        `Cloudflare 25MiB static asset limit. Move it to the CDN config in ` +
        `src/lib/upscaler/ai-engine.ts instead.`
    );
  }
  fs.copyFileSync(src, path.join(outDir, entry));
  totalBytes += stat.size;
  console.log(`  + ${entry} (${Math.round(stat.size / 1024)} KB)`);
}

console.log(
  `Synced ${REQUIRED_FILES.length} ort runtime file(s) to public/ort/ ` +
    `(${(totalBytes / 1024).toFixed(1)} KB total).`
);
console.log(
  'Note: ort-wasm-simd-threaded.asyncify.wasm (~27 MB) exceeds the ' +
    'Cloudflare 25MiB static-asset limit and is served from the pinned ' +
    'jsDelivr CDN (onnxruntime-web@1.31.1) by ai-engine.ts.'
);
