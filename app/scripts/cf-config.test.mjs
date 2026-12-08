import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';

import {
  buildEnvironment,
  findProjectRoot,
  readConfig,
  validateProductionConfig,
} from './cf-config.mjs';
import { canDeploy } from './cf-deploy-guard.mjs';

const project = fileURLToPath(new URL('../', import.meta.url));
const production = {
  name: 'fixture-worker',
  account_id: '1234567890abcdef1234567890abcdef',
  vars: {
    DATABASE_PROVIDER: 'd1',
    NEXT_PUBLIC_APP_NAME: 'Fixture',
    NEXT_PUBLIC_APP_URL: 'https://fixture.acme.dev',
  },
  d1_databases: [
    {
      binding: 'DB',
      database_name: 'fixture-db',
      database_id: '12345678-1234-1234-1234-123456789abc',
    },
  ],
};

function temporary(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'cf-ci-check-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function git(cwd, ...args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_AUTHOR_NAME: 'Fixture',
      GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
      GIT_COMMITTER_NAME: 'Fixture',
      GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

test('JSONC ignores commented provider and permits trailing commas', (t) => {
  const dir = temporary(t);
  writeFileSync(
    join(dir, 'wrangler.jsonc'),
    `{
    // "DATABASE_PROVIDER": "d1"
    /* a comment with }, // and escaped strings */
    "vars": { "DATABASE_PROVIDER": "postgresql", "NEXT_PUBLIC_APP_URL": "https://fixture.acme.dev/a//b", },
  }`
  );
  const config = readConfig(dir);
  assert.equal(config.vars.DATABASE_PROVIDER, 'postgresql');
  assert.equal(
    config.vars.NEXT_PUBLIC_APP_URL,
    'https://fixture.acme.dev/a//b'
  );
  writeFileSync(join(dir, 'wrangler.jsonc'), '{ broken:');
  assert.throws(() => readConfig(dir));
});

test('production validation supports D1 and Hyperdrive and rejects template placeholders', (t) => {
  assert.equal(validateProductionConfig(production), production);
  const pg = {
    ...production,
    d1_databases: undefined,
    vars: { ...production.vars, DATABASE_PROVIDER: 'postgresql' },
    hyperdrive: [
      { binding: 'HYPERDRIVE', id: 'abcdef1234567890abcdef1234567890' },
    ],
  };
  assert.equal(validateProductionConfig(pg), pg);
  assert.throws(
    () => validateProductionConfig({ ...pg, hyperdrive: [] }),
    /HYPERDRIVE/
  );
  assert.throws(
    () => validateProductionConfig({ ...production, account_id: '' }),
    /account_id/
  );
  const template = readFileSync(
    join(project, 'wrangler.example.jsonc'),
    'utf8'
  );
  assert.doesNotMatch(template, /jsonclean|a60c9810|STO_7Vy/);
  const dir = temporary(t);
  writeFileSync(join(dir, 'wrangler.jsonc'), template);
  assert.throws(() => validateProductionConfig(readConfig(dir)), /name/);
  const config = structuredClone(production);
  config.vars.NEXT_PUBLIC_APP_URL = 'http://localhost:3000';
  assert.throws(() => validateProductionConfig(config), /public HTTPS/);
});

for (const nested of [false, true]) {
  test(`cf:build prepares schema and public env without production env files (${nested ? 'app/' : 'root'})`, (t) => {
    const root = temporary(t);
    const app = nested ? join(root, 'app') : root;
    const bin = join(root, 'bin');
    mkdirSync(join(app, 'src/config/db'), { recursive: true });
    mkdirSync(join(app, 'scripts'));
    mkdirSync(bin);
    git(root, 'init', '-b', 'main');
    writeFileSync(join(app, 'package.json'), '{"name":"fixture"}');
    writeFileSync(join(app, 'vite.config.ts'), 'export default {}');
    const config = {
      ...production,
      vars: { ...production.vars, DATABASE_PROVIDER: 'postgresql' },
      d1_databases: undefined,
      hyperdrive: [
        { binding: 'HYPERDRIVE', id: 'abcdef1234567890abcdef1234567890' },
      ],
    };
    writeFileSync(join(app, 'wrangler.jsonc'), JSON.stringify(config));
    writeFileSync(
      join(app, 'src/config/db/schema.postgres.ts'),
      '// postgres fixture schema'
    );
    writeFileSync(
      join(app, 'src/config/db/schema.sqlite.ts'),
      '// sqlite fixture schema'
    );
    copyFileSync(
      join(project, 'scripts/db-setup.mjs'),
      join(app, 'scripts/db-setup.mjs')
    );
    writeFileSync(
      join(app, '.env.production'),
      'DATABASE_PROVIDER=mysql\nNEXT_PUBLIC_APP_URL=http://localhost:3000\n'
    );
    writeFileSync(
      join(bin, 'pnpm'),
      `#!${process.execPath}
const { spawnSync } = require('node:child_process');
const { writeFileSync } = require('node:fs');
if (process.argv[2] !== 'build') process.exit(2);
writeFileSync('observed.json', JSON.stringify({ provider: process.env.DATABASE_PROVIDER, url: process.env.NEXT_PUBLIC_APP_URL, mode: process.env.NODE_ENV }));
const result = spawnSync(process.execPath, ['scripts/db-setup.mjs'], { stdio: 'inherit' });
process.exit(result.status ?? 1);
`,
      { mode: 0o755 }
    );
    assert.equal(findProjectRoot(root), app);
    assert.equal(findProjectRoot(app), app);
    const result = spawnSync(
      process.execPath,
      [join(project, 'scripts/cf-build.mjs'), '--production'],
      {
        cwd: root,
        encoding: 'utf8',
        env: {
          PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`,
          HOME: root,
          DATABASE_PROVIDER: 'sqlite',
          NEXT_PUBLIC_APP_URL: 'http://localhost:9999',
        },
      }
    );
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(
      JSON.parse(readFileSync(join(app, 'observed.json'), 'utf8')),
      {
        provider: 'postgresql',
        url: production.vars.NEXT_PUBLIC_APP_URL,
        mode: 'production',
      }
    );
    assert.equal(
      readFileSync(join(app, 'src/config/db/schema.ts'), 'utf8'),
      '// postgres fixture schema'
    );
  });
}

test('build variables override ambient values without creating a credential file', () => {
  const env = buildEnvironment(production, {
    DATABASE_PROVIDER: 'mysql',
    NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
  });
  assert.equal(env.DATABASE_PROVIDER, 'd1');
  assert.equal(env.NEXT_PUBLIC_APP_URL, production.vars.NEXT_PUBLIC_APP_URL);
  assert.equal(env.ENV_FILE, '/dev/null');
});

test('deploy guard skips PR, uninitialized template, non-main dispatch, and stale main', (t) => {
  const root = temporary(t);
  const origin = join(root, 'remote');
  const checkout = join(root, 'checkout');
  mkdirSync(origin);
  mkdirSync(checkout);
  git(origin, 'init', '-b', 'main');
  git(origin, 'commit', '--allow-empty', '-m', 'old');
  const old = git(origin, 'rev-parse', 'HEAD');
  git(origin, 'commit', '--allow-empty', '-m', 'new');
  const current = git(origin, 'rev-parse', 'HEAD');
  git(checkout, 'init', '-b', 'main');
  git(checkout, 'remote', 'add', 'origin', origin);
  const env = {
    CF_DEPLOY_ENABLED: 'true',
    GITHUB_REF: 'refs/heads/main',
    GITHUB_EVENT_NAME: 'push',
    GITHUB_SHA: current,
  };
  assert.equal(canDeploy(env, checkout), true);
  assert.equal(canDeploy({ ...env, GITHUB_SHA: old }, checkout), false);
  assert.equal(
    canDeploy({ ...env, GITHUB_EVENT_NAME: 'workflow_dispatch' }, checkout),
    true
  );
  assert.equal(
    canDeploy({ ...env, GITHUB_EVENT_NAME: 'pull_request' }, '/missing'),
    false
  );
  assert.equal(canDeploy({ ...env, CF_DEPLOY_ENABLED: '' }, '/missing'), false);
  assert.equal(
    canDeploy(
      {
        ...env,
        GITHUB_REF: 'refs/heads/other',
        GITHUB_EVENT_NAME: 'workflow_dispatch',
      },
      '/missing'
    ),
    false
  );
  git(checkout, 'remote', 'set-url', 'origin', join(root, 'missing'));
  assert.throws(() => canDeploy(env, checkout));
});

test('workflow gates secrets and deploy behind main check, builds once and pins actions', () => {
  const workflowPath = '.github/workflows/cloudflare.yml';
  const workflow = parseYaml(
    readFileSync(
      existsSync(join(project, workflowPath))
        ? join(project, workflowPath)
        : join(project, '..', workflowPath),
      'utf8'
    )
  );
  assert.deepEqual(workflow.on.push.branches, ['main']);
  assert.ok(Object.hasOwn(workflow.on, 'pull_request'));
  assert.ok(Object.hasOwn(workflow.on, 'workflow_dispatch'));
  const job = workflow.jobs['check-build-deploy'];
  assert.equal(job.concurrency['cancel-in-progress'], false);
  assert.match(job.concurrency.group, /production/);
  assert.ok(!workflow.env.CLOUDFLARE_API_TOKEN && !job.env);
  const steps = job.steps;
  for (const step of steps.filter((s) => s.uses))
    assert.match(step.uses, /@[a-f0-9]{40}$/);
  assert.equal(steps.filter((s) => s.run === 'pnpm cf:build').length, 1);
  assert.ok(steps.some((s) => /--frozen-lockfile --prod=false/.test(s.run)));
  const guard = steps.find((s) => s.id === 'main');
  assert.match(guard.if, /refs\/heads\/main/);
  assert.match(guard.if, /CF_DEPLOY_ENABLED == 'true'/);
  assert.match(guard.if, /event_name != 'pull_request'/);
  const deploy = steps.find((s) => s.env?.CLOUDFLARE_API_TOKEN);
  assert.equal(deploy.if, "steps.main.outputs.current == 'true'");
  assert.match(deploy.run, /pnpm exec vinext deploy --skip-build/);
  assert.equal(
    steps.filter((s) => /secrets\./.test(JSON.stringify(s))).length,
    1
  );
  assert.ok(steps.indexOf(deploy) > steps.indexOf(guard));
  assert.ok(steps.find((s) => s.run === 'node scripts/cf-smoke.mjs'));
});
