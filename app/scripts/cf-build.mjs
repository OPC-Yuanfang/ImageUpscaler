import { spawnSync } from 'node:child_process';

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
  process.exitCode = result.status ?? 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
