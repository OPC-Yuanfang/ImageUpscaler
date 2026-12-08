import { spawnSync } from 'node:child_process';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  findProjectRoot,
  readConfig,
  validateProductionConfig,
} from './cf-config.mjs';

const SECRET_NAME = 'CLOUDFLARE_API_TOKEN';
const KEYCHAIN_SERVICE = 'shipany-vinext.cloudflare.api-token';

function repoName(value) {
  if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+$/.test(value)) {
    throw new Error('Expected a GitHub repository in OWNER/REPO form.');
  }
  return value;
}

function repoFromRemote(remote) {
  const match = remote.match(
    /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([^/]+\/[^/]+?)\/?$/
  );
  if (!match) {
    throw new Error('origin must point to the intended github.com repository.');
  }
  return repoName(match[1].replace(/\.git$/, ''));
}

function parseArgs(args) {
  let repo;
  let rotateToken = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--rotate-token') rotateToken = true;
    else if (args[i] === '--repo') repo = repoName(args[++i] || '');
    else if (args[i].startsWith('--repo=')) {
      repo = repoName(args[i].slice('--repo='.length));
    } else {
      throw new Error('Supported options: --repo OWNER/REPO, --rotate-token.');
    }
  }
  return { repo, rotateToken };
}

// Child output is captured even on failure. In particular, never include gh or
// security output/errors in exceptions: a failing program may echo its input.
export function setupCi({
  args = [],
  cwd = process.cwd(),
  platform = process.platform,
  env = process.env,
  log = console.log,
} = {}) {
  const options = parseArgs(args);
  const projectRoot = findProjectRoot(cwd);
  const config = readConfig(projectRoot);
  validateProductionConfig(config);

  const childEnv = { ...env, GH_HOST: 'github.com', GH_PROMPT_DISABLED: '1' };
  delete childEnv.CLOUDFLARE_API_TOKEN;
  const run = (command, commandArgs, message, input) => {
    const result = spawnSync(command, commandArgs, {
      cwd: projectRoot,
      env: childEnv,
      encoding: 'utf8',
      input,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    if (result.error || result.status !== 0) throw new Error(message);
    return result.stdout.trim();
  };

  const gitRoot = run(
    'git',
    ['rev-parse', '--show-toplevel'],
    'Run cf:setup-ci inside the project Git repository.'
  );
  run(
    'git',
    [
      '-C',
      gitRoot,
      'ls-files',
      '--error-unmatch',
      '--',
      relative(gitRoot, resolve(projectRoot, 'wrangler.jsonc')),
    ],
    'Production wrangler.jsonc must be tracked in Git. Review its public configuration, then git add -f wrangler.jsonc.'
  );
  const originRepo = repoFromRemote(
    run(
      'git',
      ['remote', 'get-url', 'origin'],
      'Cannot read the origin Git remote.'
    )
  );
  const repo = options.repo || originRepo;
  if (repo.toLowerCase() !== originRepo.toLowerCase()) {
    throw new Error(
      '--repo does not match origin. Correct origin before configuring another repository.'
    );
  }

  run(
    'gh',
    ['auth', 'status', '--hostname', 'github.com'],
    'gh is unavailable or not authenticated. Run gh auth login --hostname github.com.'
  );
  const readJson = (commandArgs, message) => {
    const output = run('gh', commandArgs, message);
    try {
      return JSON.parse(output);
    } catch {
      throw new Error(message);
    }
  };
  const target = readJson(
    ['repo', 'view', repo, '--json', 'nameWithOwner,viewerPermission'],
    'Cannot verify the GitHub repository. Check gh authentication, repository access, and network connectivity.'
  );
  if (target.nameWithOwner?.toLowerCase() !== repo.toLowerCase()) {
    throw new Error(
      'GitHub returned a different repository; no CI configuration was written.'
    );
  }
  if (target.viewerPermission !== 'ADMIN') {
    throw new Error(
      'Repository ADMIN permission is required to configure Actions secrets and variables.'
    );
  }
  const secretExists = () => {
    const names = readJson(
      ['secret', 'list', '--app', 'actions', '--repo', repo, '--json', 'name'],
      'Cannot list Actions secrets. Check repository permissions and network connectivity; no deployment enablement was written.'
    );
    if (
      !Array.isArray(names) ||
      names.some((entry) => typeof entry.name !== 'string')
    ) {
      throw new Error('GitHub returned an invalid Actions secrets list.');
    }
    return names.some((entry) => entry.name === SECRET_NAME);
  };

  const exists = secretExists();
  if (!exists || options.rotateToken) {
    let token;
    if (platform === 'darwin') {
      token = run(
        'security',
        [
          'find-generic-password',
          '-s',
          KEYCHAIN_SERVICE,
          '-a',
          config.account_id,
          '-w',
        ],
        `Cannot read the Cloudflare API token from macOS Keychain. Unlock the keychain and create a generic password with service ${KEYCHAIN_SERVICE} and account ${config.account_id} in Keychain Access, then rerun cf:setup-ci.`
      );
    } else {
      token = env.CLOUDFLARE_API_TOKEN?.trim();
    }
    if (!token) {
      throw new Error(
        platform === 'darwin'
          ? `Cloudflare API token is empty. Set the generic password in Keychain Access (service ${KEYCHAIN_SERVICE}, account ${config.account_id}), then rerun cf:setup-ci.`
          : 'No Cloudflare API token supplied. On non-macOS systems, set CLOUDFLARE_API_TOKEN explicitly in the process environment using a secure prompt, then rerun cf:setup-ci.'
      );
    }
    run(
      'gh',
      ['secret', 'set', SECRET_NAME, '--app', 'actions', '--repo', repo],
      'Cannot write the Actions secret. Check repository permissions and network connectivity; deployment was not enabled.',
      token
    );
    token = undefined;
    log(`${SECRET_NAME} ${exists ? 'rotated' : 'created'} for ${repo}.`);
  } else {
    log(
      `Preserved existing ${SECRET_NAME} for ${repo}; use --rotate-token to replace it.`
    );
  }

  if (!secretExists()) {
    throw new Error(
      'Actions secret readback did not contain CLOUDFLARE_API_TOKEN; deployment was not enabled.'
    );
  }
  run(
    'gh',
    ['variable', 'set', 'CF_DEPLOY_ENABLED', '--body', 'true', '--repo', repo],
    'Secret confirmed, but CF_DEPLOY_ENABLED could not be set. Check repository permissions and network connectivity, then rerun cf:setup-ci.'
  );
  log(
    `CI deployment enabled for ${repo}. No resources, migrations, or deployments were run.`
  );
  return { repo, created: !exists, rotated: exists && options.rotateToken };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  if (process.argv.slice(2).includes('--help')) {
    console.log('Usage: pnpm cf:setup-ci [--repo OWNER/REPO] [--rotate-token]');
  } else {
    try {
      setupCi({ args: process.argv.slice(2) });
    } catch (error) {
      console.error(`cf:setup-ci: ${error.message}`);
      process.exitCode = 1;
    }
  }
}
