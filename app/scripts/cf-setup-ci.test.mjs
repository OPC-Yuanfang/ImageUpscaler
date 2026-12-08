import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

import { setupCi } from './cf-setup-ci.mjs';

const TOKEN = 'mock-token-never-print-this';
const OLD_DIGEST = 'previous-secret-digest';
const digest = (value) => createHash('sha256').update(value).digest('hex');
const productionConfig = {
  name: 'example-product',
  account_id: '1234567890abcdef1234567890abcdef',
  compatibility_date: '2026-02-12',
  main: 'vinext/server/app-router-entry',
  vars: {
    DATABASE_PROVIDER: 'd1',
    NEXT_PUBLIC_APP_URL: 'https://product.acme.dev',
    NEXT_PUBLIC_APP_NAME: 'Example Product',
  },
  d1_databases: [
    {
      binding: 'DB',
      database_name: 'product-db',
      database_id: '12345678-1234-1234-1234-123456789abc',
    },
  ],
};

// These stand-ins never call GitHub/Keychain. State stores only a digest of the
// synthetic stdin token, so tests can prove the value never enters argv/logs.
const mockProgram = `#!${process.execPath}
const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const state = JSON.parse(fs.readFileSync(process.env.MOCK_STATE, 'utf8'));
const args = process.argv.slice(2);
const program = path.basename(process.argv[1]);
state.commands.push({ program, args, hasTokenEnv: Boolean(process.env.CLOUDFLARE_API_TOKEN) });
const save = () => fs.writeFileSync(process.env.MOCK_STATE, JSON.stringify(state));
const fail = () => { save(); process.stderr.write(process.env.MOCK_TOKEN || 'network denied'); process.exit(1); };
if (program === 'security') {
  if (state.keychainFail) fail();
  save(); process.stdout.write(process.env.MOCK_TOKEN ?? '');
} else if (args[0] === 'auth') {
  if (state.authFail) fail();
  save();
} else if (args[0] === 'repo') {
  if (state.repoFail) fail();
  save(); process.stdout.write(JSON.stringify({ nameWithOwner: state.repoName || 'owner/product', viewerPermission: state.permission || 'ADMIN' }));
} else if (args[0] === 'secret' && args[1] === 'list') {
  state.listCalls++;
  if (state.listFailAt === state.listCalls) fail();
  save();
  if (state.invalidList) process.stdout.write('not-json');
  else process.stdout.write(JSON.stringify(state.secretPresent && !(state.readbackMissing && state.listCalls > 1) ? [{ name: 'CLOUDFLARE_API_TOKEN' }] : []));
} else if (args[0] === 'secret' && args[1] === 'set') {
  const input = fs.readFileSync(0, 'utf8');
  if (state.setFail) { process.stdout.write(input); fail(); }
  if (!input.trim()) { state.emptyWrite = true; save(); process.exit(1); }
  state.secretPresent = true;
  state.secretWrites++;
  state.secretDigest = crypto.createHash('sha256').update(input).digest('hex');
  save();
} else if (args[0] === 'variable' && args[1] === 'set') {
  if (state.variableFail) fail();
  state.enabled = true; state.variableWrites++; save();
} else fail();
`;

function fixture(
  t,
  {
    state = {},
    nested = false,
    tracked = true,
    config = productionConfig,
    remote = 'git@github.com:owner/product.git',
    token = TOKEN,
  } = {}
) {
  const root = mkdtempSync(join(tmpdir(), 'cf-setup-ci-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const app = nested ? join(root, 'app') : root;
  const bin = join(root, 'bin');
  const home = join(root, 'home');
  mkdirSync(app, { recursive: true });
  mkdirSync(bin);
  mkdirSync(home);
  writeFileSync(
    join(app, 'package.json'),
    '{ "name": "fixture", "type": "commonjs" }'
  );
  writeFileSync(join(app, 'vite.config.ts'), 'export default {};');
  writeFileSync(
    join(app, 'wrangler.jsonc'),
    `// JSONC fixture, trailing comma\n${JSON.stringify(config, null, 2).replace(/\n}$/, ',\n}')}`
  );
  writeFileSync(join(bin, 'gh'), mockProgram, { mode: 0o755 });
  writeFileSync(join(bin, 'security'), mockProgram, { mode: 0o755 });
  const statePath = join(root, 'mock-state.json');
  writeFileSync(
    statePath,
    JSON.stringify({
      commands: [],
      secretWrites: 0,
      variableWrites: 0,
      listCalls: 0,
      enabled: false,
      ...state,
    })
  );
  const env = {
    PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`,
    HOME: home,
    GH_CONFIG_DIR: join(home, 'gh'),
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null',
    MOCK_STATE: statePath,
    MOCK_TOKEN: token,
  };
  const git = (args) => {
    const result = spawnSync('git', args, { cwd: root, env, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  };
  git(['init', '--quiet']);
  git(['remote', 'add', 'origin', remote]);
  if (tracked) git(['add', nested ? 'app/wrangler.jsonc' : 'wrangler.jsonc']);
  const messages = [];
  return {
    root,
    app,
    state: () => JSON.parse(readFileSync(statePath, 'utf8')),
    run: (options = {}) =>
      setupCi({
        cwd: app,
        platform: 'darwin',
        env,
        log: (message) => messages.push(message),
        ...options,
      }),
    env,
    messages,
  };
}

function assertNoSecretLeak(f, error = '') {
  const output = JSON.stringify({
    state: f.state(),
    messages: f.messages,
    error: String(error),
  });
  assert.ok(
    !output.includes(TOKEN),
    'the synthetic token must not enter logs, argv, state, or errors'
  );
  assert.ok(f.state().commands.every((entry) => !entry.hasTokenEnv));
  assert.ok(!f.state().emptyWrite);
}

test('initial setup verifies the repository, passes token only through stdin, reads back, then enables CI', (t) => {
  const f = fixture(t);
  assert.deepEqual(f.run(), {
    repo: 'owner/product',
    created: true,
    rotated: false,
  });
  const state = f.state();
  assert.equal(state.secretWrites, 1);
  assert.equal(state.secretDigest, digest(TOKEN));
  assert.equal(state.enabled, true);
  assert.deepEqual(
    state.commands.find((entry) => entry.program === 'security').args,
    [
      'find-generic-password',
      '-s',
      'shipany-vinext.cloudflare.api-token',
      '-a',
      productionConfig.account_id,
      '-w',
    ]
  );
  assert.deepEqual(
    state.commands.find(
      (entry) => entry.args[0] === 'secret' && entry.args[1] === 'set'
    ).args,
    [
      'secret',
      'set',
      'CLOUDFLARE_API_TOKEN',
      '--app',
      'actions',
      '--repo',
      'owner/product',
    ]
  );
  assert.equal(state.commands.at(-2).args[1], 'list');
  assert.equal(state.commands.at(-1).args[0], 'variable');
  assertNoSecretLeak(f);
});

test('repeat initialization preserves the existing secret and does not read the keychain again', (t) => {
  const f = fixture(t);
  f.run();
  assert.deepEqual(f.run(), {
    repo: 'owner/product',
    created: false,
    rotated: false,
  });
  assert.equal(f.state().secretWrites, 1);
  assert.equal(
    f.state().commands.filter((entry) => entry.program === 'security').length,
    1
  );
  assert.equal(f.state().enabled, true);
  assertNoSecretLeak(f);
});

test('existing secret can be used without any locally available token', (t) => {
  const f = fixture(t, {
    state: {
      secretPresent: true,
      secretDigest: OLD_DIGEST,
      keychainFail: true,
    },
    token: '',
  });
  f.run();
  assert.equal(f.state().secretWrites, 0);
  assert.equal(f.state().secretDigest, OLD_DIGEST);
  assert.equal(f.state().enabled, true);
  assert.ok(!f.state().commands.some((entry) => entry.program === 'security'));
});

test('explicit rotation replaces an existing token', (t) => {
  const f = fixture(t, {
    state: { secretPresent: true, secretDigest: OLD_DIGEST },
  });
  assert.deepEqual(
    f.run({ args: ['--repo', 'owner/product', '--rotate-token'] }),
    { repo: 'owner/product', created: false, rotated: true }
  );
  assert.equal(f.state().secretWrites, 1);
  assert.equal(f.state().secretDigest, digest(TOKEN));
  assert.equal(f.state().enabled, true);
  assertNoSecretLeak(f);
});

for (const [name, token, keychainFail] of [
  ['missing keychain item', TOKEN, true],
  ['locked keychain', TOKEN, true],
  ['empty token', '', false],
  ['whitespace token', ' \n\t', false],
]) {
  for (const existing of [false, true]) {
    test(`${name} stops ${existing ? 'rotation without overwriting an existing secret' : 'initialization without creating an empty secret'}`, (t) => {
      const f = fixture(t, {
        token,
        state: {
          keychainFail,
          secretPresent: existing,
          secretDigest: existing ? OLD_DIGEST : undefined,
        },
      });
      let error;
      assert.throws(() => {
        try {
          f.run({ args: existing ? ['--rotate-token'] : [] });
        } catch (caught) {
          error = caught;
          throw caught;
        }
      }, /Keychain|keychain|empty/);
      assert.equal(f.state().secretWrites, 0);
      assert.equal(f.state().secretDigest, existing ? OLD_DIGEST : undefined);
      assert.equal(f.state().enabled, false);
      assertNoSecretLeak(f, error);
    });
  }
}

for (const [name, state] of [
  ['gh authentication failure', { authFail: true }],
  ['repository network failure', { repoFail: true }],
  ['insufficient repository permission', { permission: 'WRITE' }],
  ['unexpected target repository from GitHub', { repoName: 'someone/else' }],
  ['secret listing network failure', { listFailAt: 1 }],
  ['invalid secret list response', { invalidList: true }],
]) {
  test(`${name} preserves an existing secret and does not enable deployments`, (t) => {
    const f = fixture(t, {
      state: { secretPresent: true, secretDigest: OLD_DIGEST, ...state },
    });
    let error;
    assert.throws(() => {
      try {
        f.run({ args: ['--rotate-token'] });
      } catch (caught) {
        error = caught;
        throw caught;
      }
    });
    assert.equal(f.state().secretWrites, 0);
    assert.equal(f.state().secretDigest, OLD_DIGEST);
    assert.equal(f.state().enabled, false);
    assert.ok(
      !f.state().commands.some((entry) => entry.program === 'security')
    );
    assertNoSecretLeak(f, error);
  });
}

test('wrong explicit target is rejected before any GitHub or keychain call', (t) => {
  const f = fixture(t);
  assert.throws(
    () => f.run({ args: ['--repo', 'wrong/repository'] }),
    /does not match origin/
  );
  assert.equal(f.state().commands.length, 0);
});

test('unfilled production configuration is rejected before any GitHub or keychain call', (t) => {
  const f = fixture(t, {
    config: { ...productionConfig, account_id: 'REPLACE_WITH_ACCOUNT_ID' },
  });
  assert.throws(() => f.run());
  assert.equal(f.state().commands.length, 0);
});

test('production configuration must be tracked, not only present locally', (t) => {
  const f = fixture(t, { tracked: false });
  assert.throws(() => f.run(), /tracked in Git/);
  assert.equal(f.state().commands.length, 0);
});

test('source in app/ works and uses the same origin repository', (t) => {
  const f = fixture(t, { nested: true });
  f.run();
  assert.equal(f.state().secretDigest, digest(TOKEN));
  assert.equal(f.state().enabled, true);
});

test('non-macOS accepts explicit CLOUDFLARE_API_TOKEN without invoking security', (t) => {
  const f = fixture(t);
  f.run({ platform: 'linux', env: { ...f.env, CLOUDFLARE_API_TOKEN: TOKEN } });
  assert.equal(f.state().secretDigest, digest(TOKEN));
  assert.equal(f.state().enabled, true);
  assert.ok(!f.state().commands.some((entry) => entry.program === 'security'));
  assertNoSecretLeak(f);
});

test('non-macOS without explicit token stops with first-time instructions', (t) => {
  const f = fixture(t);
  assert.throws(
    () => f.run({ platform: 'linux' }),
    /CLOUDFLARE_API_TOKEN.*process environment/
  );
  assert.equal(f.state().secretWrites, 0);
  assert.equal(f.state().enabled, false);
});

test('a failed secret write does not enable CI or leak captured input/error output', (t) => {
  const f = fixture(t, {
    state: { secretPresent: true, secretDigest: OLD_DIGEST, setFail: true },
  });
  let error;
  assert.throws(() => {
    try {
      f.run({ args: ['--rotate-token'] });
    } catch (caught) {
      error = caught;
      throw caught;
    }
  }, /Cannot write/);
  assert.equal(f.state().secretWrites, 0);
  assert.equal(f.state().secretDigest, OLD_DIGEST);
  assert.equal(f.state().enabled, false);
  assertNoSecretLeak(f, error);
});

for (const [name, state] of [
  ['network failure during readback', { listFailAt: 2 }],
  ['secret missing from readback', { readbackMissing: true }],
  ['variable update failure', { variableFail: true }],
]) {
  test(`${name} stops without enabling deployment`, (t) => {
    const f = fixture(t, { state });
    assert.throws(() => f.run());
    assert.equal(f.state().secretWrites, 1);
    assert.equal(f.state().enabled, false);
    assertNoSecretLeak(f);
  });
}
