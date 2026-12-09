import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import {
  buildEnvironment,
  findProjectRoot,
  readConfig,
  validateProductionConfig,
} from './cf-config.mjs';

try {
  if (process.argv.slice(2).some((arg) => arg !== '--production')) {
    throw new Error('Usage: pnpm cf:build [--production]');
  }
  const cwd = findProjectRoot();
  const config = readConfig(cwd);
  if (process.argv.includes('--production')) validateProductionConfig(config);
  const result = spawnSync('pnpm', ['build'], {
    cwd,
    env: buildEnvironment(config),
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status === 0) {
    // The ~27 MB onnxruntime .wasm is Vite-emitted dead weight: the app loads
    // the binary from a pinned CDN at runtime (see src/lib/upscaler/ai-engine.ts)
    // and Cloudflare caps static assets at 25 MiB per file.
    const assetsDir = join(cwd, 'dist', 'client', 'assets');
    const files = existsSync(assetsDir) ? readdirSync(assetsDir) : [];
    for (const file of files) {
      if (file.startsWith('ort-wasm-') && file.endsWith('.wasm')) {
        rmSync(join(assetsDir, file));
        console.log(`Removed oversized ORT asset: ${file}`);
      }
    }
  }
  process.exitCode = result.status ?? 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
