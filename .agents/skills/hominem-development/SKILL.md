---
name: hominem-development
description: Run the local development, validation, and production user-data merge commands for this repo (just/pnpm loop, local OpenTelemetry stack, merge-user-data tool). Use when starting local dev, choosing a validation command, or merging a user's local data into production. For pre-push validation via `pnpm run check` with failure triage, or crafting a Conventional Commits message with Kernel Git Commit guidance, use hominem-workflow instead.
---

# Hominem development

Repository development runbook plus development, deployment, and env rules. Per
root [AGENTS.md](../../../AGENTS.md), start local dev services (Expo/Metro,
`pnpm dev`, API, workers, databases, Docker) when a task needs one; prefer the
Browser pane's `preview_start` for browser work. Stop services you started when
done unless the user is using them.

With `pnpm dev` running, the Browser pane can open
`https://web.hominem.localhost` (`preview_start` with that `url`) and sign in as
`test@hominem.localhost`; OTP lands in the scripted mailbox (`hominem-auth-e2e`
skill). A Claude Code cloud session's egress proxy has a separate port-based
restriction on non-443 HTTPS ports.

Adding a workspace package, app, or service?
[references/adding-package-or-service.md](references/adding-package-or-service.md).

## Worktree env setup

A new worktree lacks git-ignored `.env` files. Copy them from the main checkout:

```bash
scripts/sync-worktree-env.sh            # copies whatever's missing
scripts/sync-worktree-env.sh --dry-run  # preview
scripts/sync-worktree-env.sh --force    # overwrite existing too
```

It never overwrites existing files by default, so it is safe to re-run. For every
file it just copied, it resolves this worktree's branch-prefixed URLs via
`pnpm exec portless get <name>.hominem` and patches `API_URL`, `WEB_URL`,
`CAREER_URL`, `FINANCE_URL`, `VITE_PUBLIC_API_URL`,
`HOMINEM_INTERNAL_API_URL`, and `PUBLIC_APP_URL`. This needs the portless proxy
running; if not, it leaves the copied hostnames and says so — start the proxy
and re-run with `--force`. It only touches files copied in that same run, never
existing hand-edited files.

## Portless proxy

`pnpm dev` (api/web/career/finance) runs through
[portless](https://github.com/vercel-labs/portless), configured per package via
each app's `"portless": { "name", "script": "dev:app" }` key — there is no root
`portless.json` map for turbo-driven dev. Each service gets a stable
`https://<name>.hominem.localhost` origin; portless prefixes the worktree branch
onto the hostname so worktrees don't collide.

Hostnames sit one label under `.localhost` so the session cookie can share with
`AUTH_COOKIE_DOMAIN=hominem.localhost`; browsers drop cookies set for bare
`Domain=localhost`. See the header of
`services/api/src/auth/better-auth.ts`.

The proxy is a root-owned launchd service on port 443, installed once:

```bash
sudo pnpm exec portless service install
pnpm exec portless service status
```

This writes `/Library/LaunchDaemons/sh.portless.proxy.plist` (`RunAtLoad` and
`KeepAlive` true), so it starts at boot and restarts on exit. Once running,
`pnpm dev` auto-attaches. `.env.example` defaults point at
`https://<name>.hominem.localhost` (no port). New portless apps need the
package.json key, not a root config entry.

## Verifying the local stack

After dependency or React catalog changes, run `pnpm install --frozen-lockfile`
and restart SSR apps before browser tests: a running Vite/React Router process
can retain an older `react-dom` and produce a misleading SSR `useContext` error.

```bash
curl -k -o /dev/null -w '%{http_code}\n' https://api.hominem.localhost/
curl -k -o /dev/null -w '%{http_code}\n' https://web.hominem.localhost/tasks
curl -k -o /dev/null -w '%{http_code}\n' https://career.hominem.localhost/
curl -k -o /dev/null -w '%{http_code}\n' https://finance.hominem.localhost/
```

An unauthenticated Web `/tasks` `302` is expected — it proves the web server and
auth redirect are reachable. A fixed-port Browser harness uses
`http://localhost:4040` and `http://localhost:4445`; don't mix origin sets.

For authenticated Playwright runs, prepare the disposable session in the same
shell that starts Playwright:

```bash
eval "$(pnpm --filter @hominem/api --silent e2e:setup 2>/dev/null | grep 'export ')"
pnpm --filter @hominem/web test:e2e --project=web
```

`E2E_SESSION_COOKIE` is required; skipped scenarios must keep their exact
harness limitation in evidence, not be counted as passing.

Cross-subdomain cookies need `AUTH_COOKIE_DOMAIN=hominem.localhost` (see
`.env.example` and `better-auth.ts`); without it login appears to succeed but
other apps never see the session and bounce to `/login`.

`services/api`'s hosted login page uses Vite for browser assets: in local dev,
middleware mode runs HMR on the same portless origin; production builds emit
content-hashed assets plus a manifest under `dist/public`, with no generated CSS
or browser bundle committed. `pnpm build --filter=@hominem/api...` builds those
assets before bundling the API.

## Iteration loops

Scoped commands are for iterating, not a substitute for the full gate.

- API/backend: `pnpm install`, `pnpm --filter @hominem/api dev`; run
  `pnpm lint|typecheck|build|test --filter=@hominem/api...` for the fuller lane;
  `pnpm build` for a full workspace build when needed.
- Omiro (`apps/omiro/README.md`): `just mobile rebuild` (first run or native/config
  change), `just mobile run` (everyday JS/TS), `just mobile check`.

## Commands

- `pnpm install`
- `pnpm run check` — validation gate (`check:dts`, lint, build, typecheck, test via
  turbo); also run `pnpm format:check`
- `pnpm dev|typecheck|build|test` — all packages, or scope with
  `--filter=@hominem/<pkg>...`
- `pnpm format`; `pnpm lint` / `pnpm lint:fix`
- `just db backup` (timestamped dev DB SQL backup in `~/.hominem/`),
  `just db migrate [test]`, `just db codegen`
- `pnpm --filter @hominem/api merge-user-data` — dry-run-first, insert-only
  local-to-production user-data merge (see below)
- `just mobile <action>` — Omiro run/rebuild/check/Maestro/OTA; releases build
  and upload locally (see `omiro-release`)
- `cd ~/Developer/infra/foundation && just up` / `health` / `down` — local
  infrastructure including OTLP Collector and Jaeger

## Completion gate

Before reporting work complete, follow the root [AGENTS.md](../../../AGENTS.md)
("Validation" and "Existing failures"): run `pnpm run check` plus
`pnpm format:check`, or the same checks scoped with
`--filter=@hominem/<package>...` so dependents are included. Never use a filter
to skip a check; fix failures you did not cause.

## Local OpenTelemetry

Start the foundation stack before running the API when you want local traces.
The API exports to `http://localhost:4318` from local env config.

- Jaeger: `http://localhost:16686`
- Collector logs: `cd ~/Developer/infra/foundation && just logs otel-collector`
- Local application logs stay in the service terminal

## Production user-data merge

```bash
pnpm --filter @hominem/api merge-user-data --sourceEmail <email> --targetEmail <email>
```

Plans without writing to either database. Requires `SOURCE_DATABASE_URL` and
`TARGET_DATABASE_URL`; resolves one user in each database; verifies the complete
Goose history and app schema fingerprint; writes a permission-restricted
manifest under `~/.hominem/user-data-merges/`.

Only after reviewing the manifest, run with `--apply --yes`. It then:

- creates a production `pg_dump` backup beside the manifest,
- inserts rows atomically, never updates or deletes production data,
- aborts on any non-identical primary-key or unique-key collision,
- excludes `app.ai_usage_events` and every `app.purchase_*` table.

For Fly, use a temporary proxy as `TARGET_DATABASE_URL`
(`postgresql://postgres:<password>@localhost:15432/hominem`), then close it
(`fly proxy 15432:5432 -a "$FLY_DB_APP_NAME"`) after the command finishes.

## Development rules

- Use `just` and root `pnpm` scripts as the repository command interface; package
  scripts are Turbo implementation details.
- Iterate with scoped commands, then run the full completion gate.
- Types resolve through compiled declaration contracts, not source. Package
  `exports` `types` conditions point at `build/`; declaration emit is types-only.
  Run `pnpm dev:types` alongside `pnpm dev` when editing shared types: composite
  packages watch via `tsrs -b`, API/RPC boundaries use declaration-only emit
  watchers; runtime (tsx, metro, vite) runs from source. If a type change ripples
  more than one hop, restart the TypeScript server (VS Code "TypeScript 7:
  Restart Server"). See the top comment in `tsconfig.base.json`.
- Published shared packages expose compiled artifacts. Local dev may use source
  aliases for hot reload, but CI, deployables, EAS, and external consumers must
  use the same compiled public exports.
- Keep the shared UI package registry-resolved in manifests and lockfiles. Use
  `just ui link [path]`, `just ui status`, `just ui unlink` for reversible local
  source links; never commit the local path.
- Use the same Node and pnpm versions in local dev, CI, Docker, Fly, and EAS; a
  mismatch is a defect.
- `@hominem/env` defines shared environment-variable behavior. Framework
  prefixes adapt a variable for a runtime; they must not give it a second
  meaning.
- Redact secrets from logs. Prefer a safe identifier over a raw third-party URL
  when one is available.

## Deployment rules

Each production service must have one deployment authority. A Fly app deployed
by a GitHub workflow must not also be deployed by hand outside an incident.

A deployment target is identified by:
`repository + logical service + Fly app name + checked-in configuration path +
triggering workflow`.

An accepted upload does not prove deployment succeeded; automation must verify
the resolved target and final remote deployment state. Omiro's mobile delivery
and app-specific notes live in [the Omiro README](../../../apps/omiro/README.md);
general repository and deployment rules remain here.

## Environment variables

- **Dev database**: `DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5434/hominem"`.
  Set `DATABASE_URL` explicitly for every command; never rely on a default.
- **Test database**: one per checkout; `just db test-url` prints it (see
  `hominem-database`).
