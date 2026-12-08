import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import JSON5 from 'json5';

// A project may live at the Git root or directly under app/.
export function findProjectRoot(start = process.cwd()) {
  let root;
  try {
    root = execFileSync('git', ['rev-parse', '--show-toplevel'], {
      cwd: start,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    root = resolve(start);
  }
  const projects = [root, join(root, 'app')].filter(
    (dir) =>
      existsSync(join(dir, 'package.json')) &&
      existsSync(join(dir, 'vite.config.ts'))
  );
  if (projects.length !== 1) {
    throw new Error(
      'Expected one vinext project at the repository root or app/.'
    );
  }
  return projects[0];
}

export function readConfig(projectRoot) {
  return JSON5.parse(readFileSync(join(projectRoot, 'wrangler.jsonc'), 'utf8'));
}

function required(value, label) {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    /REPLACE|placeholder|your-worker|example\.(com|invalid)/i.test(value)
  ) {
    throw new Error(
      `Fill ${label} in wrangler.jsonc before enabling deployment.`
    );
  }
}

export function publicUrl(value, label) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${label} must be a public HTTPS URL in wrangler.jsonc.`);
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    /(^localhost$|^127\.|^\[::1\]$|\.(invalid|test|example)$)/i.test(
      url.hostname
    )
  ) {
    throw new Error(`${label} must be a public HTTPS URL in wrangler.jsonc.`);
  }
  return url.href;
}

export function validateProductionConfig(config) {
  required(config.name, 'name');
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(config.name)) {
    throw new Error('Invalid Worker name in wrangler.jsonc.');
  }
  if (
    !/^[a-f0-9]{32}$/i.test(config.account_id) ||
    /^0+$/.test(config.account_id)
  ) {
    throw new Error(
      'Fill account_id in wrangler.jsonc (32 hexadecimal characters).'
    );
  }
  required(config.vars?.NEXT_PUBLIC_APP_NAME, 'vars.NEXT_PUBLIC_APP_NAME');
  required(config.vars?.NEXT_PUBLIC_APP_URL, 'vars.NEXT_PUBLIC_APP_URL');
  publicUrl(config.vars.NEXT_PUBLIC_APP_URL, 'vars.NEXT_PUBLIC_APP_URL');
  if (config.vars.CF_HEALTHCHECK_URL) {
    publicUrl(config.vars.CF_HEALTHCHECK_URL, 'vars.CF_HEALTHCHECK_URL');
  }
  const provider = config.vars?.DATABASE_PROVIDER;
  if (provider === 'd1') {
    const binding = config.d1_databases?.find((item) => item.binding === 'DB');
    required(binding?.database_name, 'd1_databases.DB.database_name');
    if (!/^[a-f0-9-]{36}$/i.test(binding?.database_id)) {
      throw new Error('Fill d1_databases.DB.database_id in wrangler.jsonc.');
    }
  } else if (provider === 'postgresql' || provider === 'postgres') {
    const binding = config.hyperdrive?.find(
      (item) => item.binding === 'HYPERDRIVE'
    );
    if (!/^[a-f0-9]{32}$/i.test(binding?.id)) {
      throw new Error('Fill hyperdrive.HYPERDRIVE.id in wrangler.jsonc.');
    }
  } else {
    throw new Error(
      'Workers DATABASE_PROVIDER must be d1 or postgresql in wrangler.jsonc.'
    );
  }
  return config;
}

export function buildEnvironment(config, ambient = process.env) {
  const env = { ...ambient, NODE_ENV: 'production', ENV_FILE: '/dev/null' };
  for (const [key, value] of Object.entries(config.vars || {})) {
    if (
      !/^[A-Z][A-Z0-9_]*$/.test(key) ||
      !['string', 'number', 'boolean'].includes(typeof value)
    ) {
      throw new Error(
        'wrangler.jsonc vars used by the build must be scalar environment variables.'
      );
    }
    env[key] = String(value);
  }
  const provider = config.vars?.DATABASE_PROVIDER;
  if (!['d1', 'postgres', 'postgresql'].includes(provider)) {
    throw new Error(
      'Set vars.DATABASE_PROVIDER to d1 or postgresql in wrangler.jsonc.'
    );
  }
  return env;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    if (process.argv[2] !== 'validate')
      throw new Error('Usage: node scripts/cf-config.mjs validate');
    validateProductionConfig(readConfig(findProjectRoot()));
    console.log('Production wrangler.jsonc is configured.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
