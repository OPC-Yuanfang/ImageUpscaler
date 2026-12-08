---
name: deploy-cloudflare
description: 'Configure or publish this Cloudflare-native vinext project: first-time D1 or Hyperdrive resources, GitHub Actions setup, manual releases, token rotation, and rollback. Use for Cloudflare Workers deployment requests; database and CMS changes are separate operations.'
argument-hint: '[--preview for a manual preview publication]'
user-invocable: true
---

# Cloudflare Workers deployment — $ARGUMENTS

This repository runs vinext with the existing Cloudflare Vite plugin. Keep that deployment architecture. Read the user's current authorization before acting: a request to implement CI or inspect deployment does not authorize resource creation, Secret writes, migrations, or publication.

## Select the operation

- **First deployment:** configure resources and runtime Worker Secrets, review production configuration, initialize the database separately, then configure CI or publish manually.
- **Configure CI:** use `pnpm cf:setup-ci`. It configures the GitHub deployment token and enablement variable only.
- **Daily release:** commit reviewed changes to `main`; GitHub Actions builds and publishes. Use manual publication only when requested.
- **Rotate credentials:** distinguish the GitHub Actions Cloudflare API token from application runtime Worker Secrets.
- **Rollback:** reconcile `main` through a revert, or perform an explicitly requested emergency Worker-version rollback.

Do not combine these operations implicitly. In particular, a code redeploy does not migrate the database, seed RBAC, create an admin account, or update CMS content.

## Locate the project and inspect state

Find the Git root and the application directory. A supported application has its `package.json`, `pnpm-lock.yaml`, `vite.config.ts`, `scripts/`, and `wrangler.jsonc` together at the Git root or under `app/`. The workflow must remain at the Git root's `.github/workflows/cloudflare.yml`, including when source lives under `app/`.

Read `AGENTS.md`, inspect `git status --short`, and preserve existing changes. Use the versions pinned in `package.json`; install full dependencies with `pnpm install --frozen-lockfile`. Run pnpm commands from the application directory.

Use the shared parser in `scripts/cf-config.mjs` for JSONC. It supports comments and trailing commas. Do not use `JSON.parse`, Python `json.loads`, or text matching to read Wrangler configuration. For production readiness:

```bash
node scripts/cf-config.mjs validate
```

When inspecting Cloudflare remotely, check command exit status. An API/network/authentication failure is not evidence that a resource is absent. Read-only checks may include `pnpm exec wrangler whoami`, `pnpm exec wrangler deployments list`, and `pnpm exec wrangler secret list` (Secret names only). Do not run them when the user asked for offline or simulated work.

There is no `vinext` branch restriction. Automated production publication uses `main`; a manual publication uses the branch the user authorized. This replaces older deployment instructions requiring the `vinext` branch or a local production env file.

## Production configuration

`wrangler.jsonc` is the single source for Worker name, `account_id`, domains/routes, database bindings, and public production `vars`. Do not infer Worker names from `package.json`. The final `vars.NEXT_PUBLIC_APP_URL` must be known before building; do not deploy a placeholder URL and repair it with a second build.

The template commits only `wrangler.example.jsonc` with placeholders and keeps local `wrangler.jsonc` ignored. In a real project, review and commit its non-secret production configuration with `git add -f wrangler.jsonc`. Existing ignored project configuration in the template workspace must not be copied into the committed example.

Required project choices:

| Configuration                  | Value to supply                                                        |
| ------------------------------ | ---------------------------------------------------------------------- |
| `name`                         | Existing or chosen Worker name                                         |
| `account_id`                   | Cloudflare account ID                                                  |
| `vars.NEXT_PUBLIC_APP_URL`     | Final HTTPS app origin                                                 |
| `vars.NEXT_PUBLIC_APP_NAME`    | Project name                                                           |
| `vars.DATABASE_PROVIDER`       | `d1` or `postgresql` (the supported `postgres` alias is also accepted) |
| `d1_databases` or `hyperdrive` | Matching resource ID and binding                                       |
| `routes`, `workers_dev`        | The project's domain/routing choice                                    |
| Other `vars`                   | Public application configuration only                                  |
| `vars.CF_HEALTHCHECK_URL`      | Optional full public health-check URL; default is the homepage         |

Runtime credentials (`AUTH_SECRET`, OAuth, payment, email, storage, model-provider secrets) belong in **Worker Secrets**. The GitHub Actions deployment token belongs in **GitHub Actions Secrets**. Neither belongs in `wrangler.jsonc`, project env files, Git, logs, or chat. Do not require `.env.production` for Worker builds or releases. Existing independent tooling such as payment provisioning or direct database administration may still have its own env-file inputs.

## First-time resources

Only perform resource mutations when the user has authorized first-time initialization. Prepare the chosen names, account, backend, and non-secret config for review; keep the existing backend on subsequent runs.

### D1

Create the selected D1 database through Cloudflare or `pnpm exec wrangler d1 create <database-name>`. Fill:

```jsonc
"vars": { "DATABASE_PROVIDER": "d1" },
"d1_databases": [
  {
    "binding": "DB",
    "database_name": "<database-name>",
    "database_id": "<created-database-id>",
    "migrations_dir": "drizzle",
  },
],
```

The repository already reads `env.DB`; do not rewrite database drivers during deployment. Initialize the database with reviewed migrations as a separate operation. For D1 that operation is `pnpm exec wrangler d1 migrations apply <database-name> --remote` after generating and reviewing the appropriate SQL. Resource initialization is not part of `cf:setup-ci` or the release workflow.

### Postgres + Hyperdrive

Use an existing Postgres database and create a Hyperdrive configuration, for example through the Cloudflare dashboard. Enter connection credentials in the service's secure interface rather than chat or committed files. Fill:

```jsonc
"vars": { "DATABASE_PROVIDER": "postgresql" },
"hyperdrive": [
  { "binding": "HYPERDRIVE", "id": "<created-hyperdrive-id>" },
],
```

Remove unused `d1_databases`. The build keeps the Postgres driver and runtime reads `env.HYPERDRIVE.connectionString`. Database migration and RBAC tooling connect directly to Postgres using a separately supplied `DATABASE_URL`, not through Hyperdrive. Do not put that URL in public `vars`.

### Runtime secrets and initial data

Configure runtime secrets through the Cloudflare dashboard or interactive `pnpm exec wrangler secret put <NAME>`. Generate `AUTH_SECRET` locally if needed. Preserve existing runtime secrets unless rotation was requested. Do not ask for their values in chat or print local env files.

Database schema initialization, RBAC/admin bootstrap, and CMS data are independent tasks. Follow repository migration rules: generate SQL for the selected dialect, review it before remote application, then apply it through the matching backend. Do not run `db:push` against production. A normal release must not generate or apply migrations as a side effect.

## Configure GitHub Actions

Run `pnpm cf:setup-ci` only when authorized to configure the project's GitHub CI. Before any writes, it validates production configuration, verifies that `wrangler.jsonc` is tracked, checks `gh auth status`, resolves the intended `OWNER/REPO`, and verifies administrator permission. `--repo OWNER/REPO` provides explicit selection and is still checked against `origin` to catch a wrong target.

On macOS the API token must be stored as a generic password in Keychain Access:

- Service: `shipany-vinext.cloudflare.api-token`
- Account: the `account_id` from `wrangler.jsonc`
- Password: a Cloudflare API token authorized for that account's required Worker deployment operations

For classic API tokens, scope `Account → Workers Scripts:Edit` to the target account. If publication changes routes or custom domains, add `Zone → Workers Routes:Edit` for the affected zones; include other permissions only for the configured asset/binding operations. Database administration for resource creation or migrations is a separate operation. Consult [Cloudflare's Workers permissions](https://developers.cloudflare.com/workers/authorization/workers/) when selecting scopes.

Have the user create or update the item in Keychain Access. Never place the token in a `security add-generic-password` argument. Setup reads it with `security find-generic-password`, checks successful execution and a nonempty result, and sends it only through stdin to:

```text
gh secret set CLOUDFLARE_API_TOKEN --app actions --repo OWNER/REPO
```

On non-macOS, the explicit `CLOUDFLARE_API_TOKEN` process environment input is supported. Use a password prompt or secret manager to populate it; never write a literal token into a shell command, env file, or temporary file.

```bash
pnpm cf:setup-ci
pnpm cf:setup-ci --repo OWNER/REPO
```

An existing Secret is kept by default, so repeat initialization does not need a local token. Setup reads back Secret names and only then sets the repository variable `CF_DEPLOY_ENABLED=true`. There is no separate account-ID Secret. A failed list/API call stops the operation; it must not be treated as an absent Secret. Missing/locked Keychain entries, empty tokens, and insufficient permissions stop setup without writing empty values or enabling releases.

## Daily automatic releases

The root workflow runs on PRs, pushes to `main`, and manual runs. Only a `main` run with repository variable `CF_DEPLOY_ENABLED=true` can publish. Leave this variable unset in the template repository.

The workflow installs complete dependencies with a frozen lockfile, then runs:

```bash
pnpm ci:check
pnpm cf:build
```

`ci:check` includes the existing pure AI-config fixture and deployment tests with mock `gh`/`security` and isolated fixtures. No general application test suite is claimed. `cf:build` parses public variables from `wrangler.jsonc`, generates the matching local schema, and runs the production build. It does not need a local `.env.production`, mutate remote data, or receive Cloudflare credentials.

Production runs share a concurrency group with cancellation disabled. Immediately before publication, the workflow checks its SHA against remote `main` and skips outdated commits. The Cloudflare token is scoped to the publication step. PRs never receive it.

The locked vinext CLI supports:

```bash
pnpm exec vinext deploy --skip-build
```

This publishes the same `dist/` and Cloudflare deployment metadata produced in the current runner; do not rebuild in the deployment step. After publication the workflow checks `vars.CF_HEALTHCHECK_URL`, or the app homepage if unset. A failing HTTP check marks the run failed; publication has already happened and rollback remains an explicit operation.

## Manual publication

For a user-authorized manual code release to an already configured Worker:

```bash
bash scripts/deploy-cf.sh          # validate configuration; ask before publication
bash scripts/deploy-cf.sh --yes    # already authorized
bash scripts/deploy-cf.sh --preview --yes
```

The script validates config, runs checks, builds once, and calls `vinext deploy --skip-build`. Without `--yes`, noninteractive runs exit `2` after configuration validation. It does not create resources, upload runtime secrets, generate/apply migrations, or depend on a local production env file. Preview publication uses the same configured variables and bindings; it does not create an independent database or secret environment.

## Credential rotation

For the GitHub deployment token, replace the Keychain entry (or explicit non-macOS environment value), then run:

```bash
pnpm cf:setup-ci --rotate-token
```

Only this flag replaces an existing GitHub Secret. Verify a subsequent release before revoking the previous Cloudflare token. Runtime application secrets rotate separately through Worker Secrets and are never copied into the GitHub deployment-token Secret.

## Rollback

For an ordinary code rollback, revert the faulty change on `main`; CI checks, builds, and releases the new revert commit. Do not manually run an old workflow SHA: the current-`main` check will skip it.

For an explicitly requested emergency Worker-version rollback:

1. Set `CF_DEPLOY_ENABLED=false` using `gh variable set CF_DEPLOY_ENABLED --body false --repo OWNER/REPO`.
2. Wait for any in-flight deployment to finish; disabling the variable does not undo an already running publication.
3. Inspect `pnpm exec wrangler deployments list` and select the intended previous version.
4. Run `pnpm exec wrangler rollback <version-id>` under the user's authorization and check the configured public URL.
5. Reconcile `main` before re-enabling automatic releases, or the next release will replace the emergency rollback.

Worker code rollback does not restore database schema, CMS content, or other data. Plan those reversals separately when applicable.
