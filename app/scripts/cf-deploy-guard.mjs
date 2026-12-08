import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function canDeploy(env = process.env, cwd = process.cwd()) {
  if (
    env.CF_DEPLOY_ENABLED !== 'true' ||
    env.GITHUB_REF !== 'refs/heads/main' ||
    !['push', 'workflow_dispatch'].includes(env.GITHUB_EVENT_NAME)
  )
    return false;

  // A failed lookup is an error, not evidence that this commit is outdated.
  const remote = execFileSync(
    'git',
    ['ls-remote', '--exit-code', 'origin', 'refs/heads/main'],
    {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  return remote.trim().split(/\s+/)[0] === env.GITHUB_SHA;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    const current = canDeploy();
    appendFileSync(process.env.GITHUB_OUTPUT, `current=${current}\n`);
    console.log(
      current
        ? 'Current main: deployment may proceed.'
        : 'Deployment skipped (disabled, non-main, or outdated commit).'
    );
  } catch {
    console.error(
      'Could not verify current main; deployment stopped. Check repository access/network.'
    );
    process.exitCode = 1;
  }
}
