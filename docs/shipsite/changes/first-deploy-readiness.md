# First-deploy readiness: imageupscaler.dev

Base SHA: `af2e9af1a346e71cdc0927f2c7625cef1a836fdb`

## Conclusion

The repository's current code at Base SHA can go live as-is. No file has to
change for the first deployment: the Cloudflare workflow builds and checks the
source, and every site-specific value (including the `imageupscaler.dev`
canonical domain) is read from environment/configuration at build and runtime.
Domain switching is an owner-approved platform action performed through
Cloudflare routing plus deployment environment variables — not through source
edits.

## CI / deploy entrypoints

- Workflow: `app/.github/workflows/cloudflare.yml` — runs on `pull_request`,
  `push` to `main`, and `workflow_dispatch`; installs with
  `pnpm install --frozen-lockfile --prod=false`, runs isolated checks via
  `pnpm ci:check`, then `pnpm cf:build`.
- Build: `app/scripts/cf-build.mjs` (`pnpm cf:build`) — validates
  `wrangler.jsonc`, injects config vars into the build environment, builds, and
  strips oversized ORT `.wasm` assets.
- Config validation: `app/scripts/cf-config.mjs` (`node scripts/cf-config.mjs
  validate`) — rejects placeholder/unfilled production configuration.
- Deploy guard: `app/scripts/cf-deploy-guard.mjs` — deploys only when
  `CF_DEPLOY_ENABLED == 'true'`, the event is a `push`/`workflow_dispatch` on
  `main`, and `GITHUB_SHA` still matches `origin/main`.
- Deploy: `pnpm exec vinext deploy --skip-build` (workflow step, or manually
  via `app/scripts/deploy-cf.sh [--yes] [--preview]`).
- Post-deploy smoke: `app/scripts/cf-smoke.mjs` — hits `CF_HEALTHCHECK_URL` or
  the homepage derived from `NEXT_PUBLIC_APP_URL`.
- CI enablement helper: `app/scripts/cf-setup-ci.mjs` (`pnpm cf:setup-ci`) —
  sets the `CLOUDFLARE_API_TOKEN` Actions secret and `CF_DEPLOY_ENABLED=true`.

## Canonical-domain / imageupscaler.dev touchpoints (set via env/config, not edits)

- `wrangler.jsonc` (created from `app/wrangler.example.jsonc`):
  - `vars.NEXT_PUBLIC_APP_URL` → `https://imageupscaler.dev` — canonical base
    URL used by the build and the smoke check; must be a public HTTPS URL.
  - `vars.NEXT_PUBLIC_APP_NAME` → site display name.
  - `vars.CF_HEALTHCHECK_URL` (optional) → explicit post-deploy check URL,
    e.g. `https://imageupscaler.dev/`.
  - `account_id`, `d1_databases.DB.database_id` (or Hyperdrive) — platform
    resource identifiers, filled at deploy time.
- `app/src/config/index.ts`: `app_url` reads `NEXT_PUBLIC_APP_URL` — no hard
  coded production domain in source.
- `app/src/app/robots.ts` and `app/src/app/sitemap.ts`: derive all absolute
  URLs (sitemap pointer, host references) from the shared `baseUrl` locale
  config, which follows `NEXT_PUBLIC_APP_URL` — the domain flows through
  automatically once the variable is set; no file edits needed.
- Cloudflare custom domain `imageupscaler.dev` for the Worker, and the GitHub
  Actions secrets/variables (`CLOUDFLARE_API_TOKEN`, `CF_DEPLOY_ENABLED`), are
  platform-side settings applied during go-live.

## Checks before go-live

`pnpm ci:check` in `app/` (the workflow's "Isolated checks" step) is the
required gate. The deterministic runtime builds, previews and runs these
checks against the unchanged Base SHA; on success it publishes and switches
the domain per the owner-approved Change.
