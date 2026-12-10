# First deploy readiness audit

Audited at pinned base commit `ac01cdd97ebc4a2dca4c26f1284333c08200816e`.

## Conclusion

**No source, config, or workflow file changes are needed for the first deploy.** The site's first deploy uses the repository's current code exactly as it exists at the pinned base SHA. The build, checks, and deploy pipeline below all run against that code unmodified, and the preview of the current code passes its checks before going live.

## Build entrypoint

The application lives under `app/` (see `app/package.json`):

- `pnpm build` → `vinext build` (Next.js App Router on Vite via vinext); `prebuild` runs `node scripts/db-setup.mjs`.
- `pnpm cf:build` → `node scripts/cf-build.mjs`, which reads `wrangler.jsonc` (created locally from the committed template `app/wrangler.example.jsonc`), injects build environment variables via `buildEnvironment()` in `scripts/cf-config.mjs`, runs `pnpm build`, and strips the oversized ORT `.wasm` assets from `dist/client/assets` (loaded from a pinned CDN at runtime instead).
- Worker entrypoint for Cloudflare: `vinext/server/app-router-entry` (per `app/wrangler.example.jsonc`, with `nodejs_compat`).

## Checks that will run

### ShipSite build check — `.github/workflows/shipsite-check.yml`

The `check` job downloads the sealed source of the version under check, builds it, runs the accessibility and backend checks via `shipsite-link --ci-check`, and reports the verdict to ShipSite. It never deploys and never writes to the repository. This is the gate a change must pass before reaching the repository; for this first deploy the checked version is the current code at the pinned base SHA, and its preview passes these checks before the deploy goes live.

### Repository CI — `app/.github/workflows/cloudflare.yml` (runs on pull request, push to main, and manual dispatch)

1. **Install**: `pnpm install --frozen-lockfile --prod=false` (pnpm 10, Node 24.21.0).
2. **Isolated checks**: `pnpm ci:check` → `node --import tsx scripts/ai-config-fixture.ts && node --test scripts/cf-*.test.mjs` (defined in `app/package.json`).
3. **Production configuration validation** (main pushes when `CF_DEPLOY_ENABLED`): verifies `wrangler.jsonc` is committed and runs `node scripts/cf-config.mjs validate` (`validateProductionConfig` checks Worker name, account id, app name/URL, healthcheck URL, and D1/Hyperdrive bindings).
4. **Production build**: `pnpm cf:build` (no deployment credentials present).
5. **Deploy guard**: `node scripts/cf-deploy-guard.mjs` — deployment proceeds only when `CF_DEPLOY_ENABLED=true`, the ref is `refs/heads/main` on `push`/`workflow_dispatch`, and `GITHUB_SHA` still matches remote `main` (`canDeploy()`).
6. **Deploy**: `pnpm exec vinext deploy --skip-build` using `CLOUDFLARE_API_TOKEN` from Worker secrets.
7. **Smoke test**: `node scripts/cf-smoke.mjs` — polls the public healthcheck URL (default: the site homepage from `NEXT_PUBLIC_APP_URL`) up to 6 times over HTTPS and fails the job if it never returns a success status.

## Audit scope

Files reviewed, none modified: `app/package.json`, `app/next.config.ts`, `app/wrangler.example.jsonc`, `app/scripts/cf-build.mjs`, `app/scripts/cf-config.mjs`, `app/scripts/cf-deploy-guard.mjs`, `app/scripts/cf-smoke.mjs`, `app/.github/workflows/cloudflare.yml`, `.github/workflows/shipsite-check.yml`.
