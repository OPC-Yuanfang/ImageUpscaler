# ShipAny vinext

**The Cloudflare-native edition of [ShipAny Next](https://github.com/shipany-ai/shipany-next)** — a headless SaaS engine for building AI-powered products with Claude Code. Pre-wired business logic (payments, credits, subscriptions, auth, RBAC, i18n, CMS) with minimal UI — you build your product pages on top, and deploy to **Cloudflare Workers** with one command.

Runs Next.js App Router (next ^16.0.7) on Vite via [vinext](https://www.npmjs.com/package/vinext) + `@cloudflare/vite-plugin`. Database: **D1** (zero infra, default) or **Postgres via Hyperdrive**. If you deploy to Node/Docker/Vercel instead, use upstream [shipany-next](https://github.com/shipany-ai/shipany-next).

## Quick Start

```bash
pnpm install
cp .env.example .env.development   # then fill in the values (AUTH_SECRET etc.)
pnpm db:push
pnpm rbac:init --admin-email=admin@example.com --admin-password=your-password
pnpm dev
```

> Local env lives in `.env.development` (gitignored). It is loaded by both `vinext dev`
> and the `db:*` scripts. Only `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_APP_NAME`,
> `DATABASE_PROVIDER`, `DATABASE_URL`, and `AUTH_SECRET` are required to boot.

## Features

- **Auth** — Email/password + Google/GitHub OAuth via better-auth
- **Payment** — Stripe, Creem, Waffo, Alipay, WeChat Pay (provider-dependent checkout/subscriptions/webhooks); PayPal adapter exists but is not wired into the business payment manager. See [TEMPLATE-REUSE.md](TEMPLATE-REUSE.md)
- **Credits** — expiresAt-ordered consumption, expiration, auto-grant on signup
- **RBAC** — Roles, permissions, wildcard matching, admin panel management
- **API Keys** — CRUD + validation
- **Invite Codes** — Trial activation, batch generation, usage tracking
- **CMS** — Categories and posts with full CRUD
- **Image Upload** — Drop / paste / click uploader; uses S3/R2 if configured, falls back to inline base64 (size-capped) stored in DB
- **i18n** — English + Chinese via next-intl, locale-aware routing
- **Admin Panel** — Full-featured admin with grouped sidebar navigation:
  - **RBAC** — Users (role assignment), Roles (permission management), Permissions
  - **Content** — Categories, Posts (with status tabs, category selector)
  - **Billing** — Payments, Subscriptions, Credits (with type/status tabs)
  - **Settings** — Collapsible config groups (General, Auth, Payment, Email, Storage, AI)
  - System switcher dropdown (Admin / Dashboard / Landing)
- **Dashboard** — Client-side rendered with shadcn sidebar
- **MDX Pages** — Privacy policy, terms of service, cookie policy (contact email via `SUPPORT_EMAIL`), extensible via skill
- **Cookie Consent** — Config-aware, region-aware banner (EEA/UK/CH via `cf-ipcountry`): appears only when GA4/AdSense is actually configured and lists only those categories; scripts load after opt-in, Plausible exempt (cookieless), GPC auto-deny, per-decision `consent_log` table; toggle in admin Settings → Analytics → Cookie Consent
- **Database** — SQLite (dev) / PostgreSQL / MySQL via Drizzle ORM
- **All code self-contained** — no external packages for business logic

## Tech Stack

- Next.js App Router (next ^16.0.7, React 19, TypeScript) running on Vite via vinext
- Cloudflare Workers runtime (`@cloudflare/vite-plugin`, wrangler)
- shadcn/ui v4 (Base Nova style, Tailwind CSS 4)
- better-auth + Drizzle ORM (D1 / Postgres+Hyperdrive in production, sqlite/postgres/mysql in local dev)
- next-intl for i18n

## Deploy to Cloudflare

GitHub Actions checks PRs and builds production output without Cloudflare credentials. A push to `main`, or a manual workflow run on `main`, can deploy the same build to an existing Worker. Production runs are serialized and compare their commit with the current remote `main` immediately before deployment; outdated runs skip publication. The template does **not** deploy until the repository variable `CF_DEPLOY_ENABLED` is exactly `true`.

### First project setup

1. Use the pinned Node and pnpm versions in `package.json` and install full build dependencies with `pnpm install --frozen-lockfile`.
2. Create the Cloudflare resources separately, using the dashboard or `/deploy-cloudflare`: choose D1 (`DB` binding) or Postgres + Hyperdrive (`HYPERDRIVE` binding). Initialize the database with reviewed migrations; configure runtime Worker Secrets such as `AUTH_SECRET`, OAuth, payment, and storage credentials separately. CI neither creates resources nor migrates data.
3. Fill `wrangler.jsonc` from `wrangler.example.jsonc`. It is the single production source for Worker `name`, `account_id`, routes/custom domains, database bindings, and public `vars`. Set `vars.DATABASE_PROVIDER`, `vars.NEXT_PUBLIC_APP_URL`, `vars.NEXT_PUBLIC_APP_NAME`, and any other public variables the project uses. Optionally set `vars.CF_HEALTHCHECK_URL` to a complete public URL; by default deployment checks the app homepage. Use the final public URL before building.
4. In the **new project**, review and commit the non-secret production config with `git add -f wrangler.jsonc`. The template keeps only placeholder values in its committed example and ignores local `wrangler.jsonc` so existing local project IDs do not enter the template. Never put tokens, database passwords, or runtime secrets in `vars`.
5. Keep the workflow in the Git root at `.github/workflows/cloudflare.yml`. Application files may live at the Git root or under `app/`; for the latter, keep `package.json`, the lockfile, `scripts/`, `wrangler.jsonc`, and the application source together under `app/`, and run pnpm commands there. Do not put the workflow under `app/.github`.

### Configure GitHub Actions

Sign in with `gh auth login` and ensure `origin` points at the intended GitHub project. The setup command validates the target repository, administrator permission, tracked production configuration, and successful Secret-list responses before writing anything.

On macOS, store a Cloudflare API token in **Keychain Access** as a generic password:

- Service/item name: `shipany-vinext.cloudflare.api-token`
- Account: the `account_id` from `wrangler.jsonc`
- Password: a token scoped to that Cloudflare account with permission to deploy the Worker and its configured assets/routes

For a classic API token, scope `Account → Workers Scripts:Edit` to the target account. Add `Zone → Workers Routes:Edit` for affected zones when releases change routes or custom domains, and any permissions required by the project's actual asset/binding operations. Database creation and migrations are outside CI; do not grant database-administration access for those operations through this release token. See [Cloudflare's Workers permissions](https://developers.cloudflare.com/workers/authorization/workers/).

Enter the token in Keychain Access rather than a shell command argument. Then run:

```bash
pnpm cf:setup-ci
# Explicit selection is also checked against origin:
pnpm cf:setup-ci --repo OWNER/REPO
```

The command captures `security find-generic-password` output, verifies success and a nonempty token, and passes it to `gh secret set CLOUDFLARE_API_TOKEN --app actions --repo OWNER/REPO` through stdin. It preserves an existing Secret by default. Only after confirming the Secret name exists does it set `CF_DEPLOY_ENABLED=true`. The account ID stays in `wrangler.jsonc`; there is no account-ID Secret. No Cloudflare resources, migrations, or deployments are performed by this command.

On non-macOS systems, supply `CLOUDFLARE_API_TOKEN` explicitly in the process environment. In Bash, interactive input avoids a token literal in shell history or arguments:

```bash
read -r -s -p 'Cloudflare API token: ' CLOUDFLARE_API_TOKEN
printf '\n'
export CLOUDFLARE_API_TOKEN
pnpm cf:setup-ci
unset CLOUDFLARE_API_TOKEN
```

Missing or locked Keychain entries, empty tokens, network errors, insufficient permissions, unfilled config, or a mismatched repository stop setup without enabling deployment. A rerun preserves an existing token; use `--rotate-token` only when replacing it intentionally.

GitHub writes are separate requests: if the Secret write succeeds but readback or variable update fails, the Secret may already be stored while deployment remains disabled. Fix access/connectivity and rerun setup; it will preserve that Secret.

### Daily releases and verification

```bash
pnpm ci:check
pnpm cf:build
```

`ci:check` runs the existing AI configuration fixture plus isolated deployment tests using simulated `gh` and `security`; it does not call live providers. The repository has no general application test suite wired into this command. `cf:build` supplies public production variables from JSONC, generates the matching local schema file, and runs the production build without requiring `.env.production`. Generating `schema.ts` does not migrate a database.

Merge code and reviewed `wrangler.jsonc` changes into `main` to release. Actions installs full dependencies with a frozen lockfile and pins each action to a full commit SHA. Only the deployment step receives `CLOUDFLARE_API_TOKEN`; PRs and disabled templates cannot deploy. The locked vinext version supports `pnpm exec vinext deploy --skip-build`, so deployment publishes the build that passed checks without rebuilding. A failed public-URL check fails the run after publication; it does not automatically roll back.

For an explicitly authorized manual deployment to an already configured Worker, `bash scripts/deploy-cf.sh --yes` runs the same checks, build, and skip-build publication. `--preview` selects a preview publication; runtime configuration still comes from `wrangler.jsonc`. There is no local branch restriction. Database migrations, RBAC/bootstrap, and CMS content changes remain separate operations. See the [deployment skill](.claude/skills/deploy-cloudflare/SKILL.md) for first-time resource setup and manual operation details.

### Rotation and rollback

To rotate the CI token, replace the Keychain entry (or the explicit non-macOS environment value), then run `pnpm cf:setup-ci --rotate-token`. Revoke the old Cloudflare token after verifying the replacement. Runtime Worker Secret rotation remains a separate `wrangler secret put <NAME>` operation.

For a normal code rollback, revert the faulty change on `main` and let CI check, build, and release that commit. For an urgent Worker-version rollback, first disable automatic releases with `gh variable set CF_DEPLOY_ENABLED --body false --repo OWNER/REPO`, wait for any in-flight deployment to finish, and use `pnpm exec wrangler rollback <version-id>`. Reconcile `main` before enabling releases again, or the next release will replace the emergency rollback. Worker rollback does not restore database or CMS data.

## Relationship to shipany-next (upstream)

New features are developed in [shipany-next](https://github.com/shipany-ai/shipany-next) and pulled into this repo with the `/sync-upstream` skill. This repo owns the Vite/Cloudflare layer (`vite.config.ts`, `wrangler*`, Workers DB wiring, deploy skill); on sync conflicts in those paths, this repo's version wins. Never push this repo's commits back upstream.

## Project Structure

```
src/
├── core/           # Infrastructure (db, auth, payment, email, storage, ai, i18n)
├── modules/        # Business logic (payment, credits, subscriptions, apikeys, rbac, posts, taxonomy)
├── config/         # Environment, DB schema, locale translations
├── app/
│   ├── [locale]/   # Pages (landing, auth, dashboard, admin, legal)
│   └── api/        # REST endpoints
├── components/     # Shared UI (app-layout, app-sidebar, data-table, user-menu, shadcn)
└── lib/            # Utilities (hash, resp, cookie, cache, rate-limit)
```

## Admin Panel

The admin panel (`/admin`) provides a complete back-office interface:

| Section  | Pages                            | Features                                          |
| -------- | -------------------------------- | ------------------------------------------------- |
| Overview | Dashboard                        | Stats overview                                    |
| RBAC     | Users, Roles, Permissions        | Full CRUD, role assignment, permission management |
| Content  | Categories, Posts                | Full CRUD, status tabs, category selector         |
| Billing  | Payments, Subscriptions, Credits | Server-side pagination, type/status tabs, search  |
| Settings | System config                    | Collapsible groups, tabbed sections, all i18n     |

All admin pages include:

- Server-side paginated data tables with search
- Dialog-based create/edit/delete forms
- Complete English and Chinese translations

## Commands

| Command            | Description                                                                |
| ------------------ | -------------------------------------------------------------------------- |
| `pnpm dev`         | Start dev server                                                           |
| `pnpm build`       | Production build                                                           |
| `pnpm ci:check`    | Isolated fixtures and deployment tests                                     |
| `pnpm cf:build`    | Workers production build using public vars from wrangler.jsonc             |
| `pnpm cf:setup-ci` | Configure the GitHub Actions token and enable production releases          |
| `pnpm db:setup`    | Copy schema template for chosen database                                   |
| `pnpm db:push`     | Push schema to database (dev)                                              |
| `pnpm db:generate` | Generate migration SQL (production)                                        |
| `pnpm db:migrate`  | Run migrations (production)                                                |
| `pnpm db:studio`   | Drizzle Studio GUI                                                         |
| `pnpm rbac:init`   | Create roles + permissions + optional admin user                           |
| `pnpm rbac:assign` | Assign role to user                                                        |
| `pnpm waffo:setup` | Provision Waffo store/products from a config template (dry-run by default) |

## Waffo Payments

Waffo ([docs](https://docs.waffo.ai/)) keeps prices and billing periods on
its own products, so provisioning is scripted instead of hand-done in the
dashboard. Each concern has a single source:

- **`.env.development` / `.env.production`** — identity: `WAFFO_MERCHANT_ID`,
  `WAFFO_PRIVATE_KEY`, `WAFFO_STORE_NAME`, optional `WAFFO_STORE_ID`
  (backfilled by the script), `WAFFO_ENVIRONMENT`, `WAFFO_WEBHOOK_URL`.
  `--env=test` reads `.env.development`, `--env=prod` reads
  `.env.production`; the same file's `DATABASE_*` decides which config DB
  the script writes to.
- **`scripts/waffo.config.{test,prod}.jsonc`** — product whitelist. Its
  merchant/store/environment sections are a view-only snapshot of the env
  file (the script never reads them; the private key is never echoed).
- **`src/config/pricing.ts`** — product details (prices, credits, periods).

Steps:

1. Create an API key in the Waffo dashboard (API & Development) — note the
   `MER_…` merchant ID and download the private key (shown once). Test and
   prod keys are separate.
2. Fill the `WAFFO_*` block in the environment file, then scaffold the
   product whitelist from the catalog (`--init` never overwrites):
   ```bash
   pnpm waffo:setup --init --env=test   # → scripts/waffo.config.test.jsonc
   ```
   Delete products you don't sell via Waffo — every remaining entry is
   provisioned.
3. Review the plan, then apply:
   ```bash
   pnpm waffo:setup --env=test            # dry-run
   pnpm waffo:setup --env=test --apply    # provision (test)
   pnpm waffo:setup --env=prod --apply    # provision + publish (prod)
   ```
   On `--apply` the script creates the store (backfills `WAFFO_STORE_ID`
   into the env file and the jsonc snapshot), syncs products keyed by the
   catalog — idempotent, safe to re-run; price changes update products in
   place as new Waffo versions — backfills `waffoProductId` into the jsonc,
   registers the webhook when `WAFFO_WEBHOOK_URL` is set, and writes the
   `waffo_*` DB config rows (credentials included).

Config files under `scripts/` are gitignored (per-machine generated state);
only `waffo.config.example.jsonc` is tracked. With `DATABASE_PROVIDER=d1`
the script prints the SQL to apply manually instead of writing the DB. A
running dev server caches DB configs for 1h — restart it after applying.

## Claude Code Skills

| Skill                | What it does                                             |
| -------------------- | -------------------------------------------------------- |
| `/quick-start`       | Build a complete SaaS from a brief or reference URL      |
| `/new-module`        | Create a backend module (service + API)                  |
| `/new-page`          | Create a dashboard page (client component + nav)         |
| `/new-static-page`   | Create an MDX content page (legal, about, FAQ)           |
| `/deploy-cloudflare` | Deploy to Cloudflare Workers (D1 or Postgres+Hyperdrive) |
| `/sync-upstream`     | Pull the latest features from shipany-next               |

## Environment Variables

```env
# Required
NEXT_PUBLIC_APP_URL=http://localhost:3000
NEXT_PUBLIC_APP_NAME=My App
NEXT_PUBLIC_APP_LOGO=/logo.png
DATABASE_PROVIDER=sqlite
DATABASE_URL=file:data/local.db
AUTH_SECRET=generate-with-openssl-rand-base64-32

# Optional
NEXT_PUBLIC_DEFAULT_LOCALE=en
# Contact email rendered as a mailto link on privacy-policy / terms-of-service pages
SUPPORT_EMAIL=
STRIPE_SECRET_KEY=
# Waffo Pancake (https://docs.waffo.ai/) — provisioning source for
# `pnpm waffo:setup`; the script writes these into the DB config (DB overrides env)
WAFFO_MERCHANT_ID=
WAFFO_PRIVATE_KEY=
WAFFO_STORE_NAME=
WAFFO_STORE_ID=
WAFFO_ENVIRONMENT=
WAFFO_WEBHOOK_URL=
WAFFO_WEBHOOK_PUBLIC_KEY=
RESEND_API_KEY=
REPLICATE_API_TOKEN=

# Storage (optional — image upload falls back to inline base64 if unset)
STORAGE_ENDPOINT=
STORAGE_REGION=auto
STORAGE_ACCESS_KEY=
STORAGE_SECRET_KEY=
STORAGE_BUCKET=
STORAGE_PUBLIC_DOMAIN=
INLINE_IMAGE_MAX_KB=2048
```

## License

This is proprietary software. See [LICENSE](./LICENSE) for the full license agreement.

**ShipAny** — [shipany.ai](https://shipany.ai)
