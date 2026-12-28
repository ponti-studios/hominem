---
name: hominem-development
description: Run the local development, validation, and production user-data merge commands for this repo (just/pnpm loop, local OpenTelemetry stack, merge-user-data tool). Use when starting local dev, choosing a validation command, or merging a user's local data into production. For pre-push validation via `pnpm run check` with failure triage, or crafting a Conventional Commits message with Kernel Git Commit guidance, use hominem-workflow instead.
---

# Hominem development

This skill is the repository's development runbook and also holds the
development and deployment rules and environment-variable facts. Per the root [AGENTS.md](../../../AGENTS.md), you
may start local dev services yourself (Expo/Metro, `pnpm dev`, the API,
workers, databases, Docker) when a task needs one running. Prefer the Browser
pane's `preview_start` for anything you'll drive or screenshot in a browser.
Stop services you started once you're done with them, unless the user is
actively using them.

With `pnpm dev` running, the Browser pane can open
`https://web.hominem.localhost` directly (`preview_start` with that `url`) and
sign in as `test@hominem.localhost`; the code lands in the scripted mailbox
(`hominem-auth-e2e` skill).

A Claude Code cloud session's egress proxy has a separate, port-based
restriction on non-443 HTTPS ports.

Adding a workspace package, app, or service? Follow
[references/adding-package-or-service.md](references/adding-package-or-service.md).

## First-time setup: env files in a new worktree

A freshly created worktree has none of the git-ignored `.env` files each
app/service/package needs (they hold real secrets, so they're never
committed). Copy them over from the main checkout in one step:

```bash
scripts/sync-worktree-env.sh            # copies whatever's missing
scripts/sync-worktree-env.sh --dry-run  # preview without changing anything
scripts/sync-worktree-env.sh --force    # also overwrite files that already exist
```

It never overwrites an existing file by default, so it's safe to re-run.
Copying alone would leave the main checkout's plain portless hostnames
(`api.hominem.localhost`, `career.hominem.localhost`, ...) in place, but a linked worktree
is actually served at a branch-prefixed hostname (see "First-time setup:
portless proxy" below) — so for every file it just copied, the script also
resolves this worktree's real URLs via `pnpm exec portless get <name>.hominem` and
patches the `API_URL`/`WEB_URL`/`CAREER_URL`/`FINANCE_URL`/
`VITE_PUBLIC_API_URL`/`HOMINEM_INTERNAL_API_URL`/`PUBLIC_APP_URL` values in
place. This needs the portless proxy already running (see below) — if it
isn't, the script leaves the copied URLs as-is and says so; start the proxy
and re-run with `--force` to patch them. It only ever touches files it just
copied in that same run, so a file that already existed (and was therefore
skipped) is never rewritten — hand-edited values are left alone.

## First-time setup: portless proxy

`pnpm dev` for `api`/`web`/`career`/`finance` runs through
[portless](https://github.com/vercel-labs/portless), configured per-package
(each app's `package.json` has its own `"portless": { "name", "script" }`
key — see below; there is no root `portless.json`), which gives each service
a stable `https://<name>.hominem.localhost` URL instead of
a fixed port — this is what lets the same app run from multiple worktrees
without a port collision (portless prefixes the worktree's branch name onto
the hostname automatically).

Hostnames sit one label under `.localhost` (`web.hominem.localhost`), so the
session cookie can be shared with `AUTH_COOKIE_DOMAIN=hominem.localhost`.
Browsers silently drop a cookie set for bare `Domain=localhost`. See
the header of `services/api/src/auth/better-auth.ts`.

The proxy runs on port 443 (the default HTTPS port, so origins need no
`:port` suffix — just `https://<name>.hominem.localhost`), bound as a **root-owned
launchd service** installed once via:

```bash
sudo pnpm exec portless service install
```

This writes `/Library/LaunchDaemons/sh.portless.proxy.plist`
(`RunAtLoad`/`KeepAlive` both true), so the proxy starts at boot and
restarts itself if it ever dies. Check `pnpm exec portless service status`
if you're unsure whether it's installed and running. Once it's up,
`pnpm dev` runs auto-attach to it instead of trying to start their own.
`.env.example` defaults already point at `https://<name>.hominem.localhost` (no
port).

Each of `api`/`web`/`career`/`finance`'s `package.json` has its own
`"portless": { "name", "script": "dev:app" }` key — that's what portless
actually reads when a package's own `"dev": "portless"` script runs (a root
`portless.json` apps map is only consulted for the bare, monorepo-wide
`portless` command, which this repo's turbo-driven `pnpm dev` never uses).
If you add a new portless-fronted app, give it this key, not a root config
entry.

## Verifying the local stack

After dependency or React catalog changes, run `pnpm install --frozen-lockfile`
and restart SSR apps before browser tests. An already-running Vite/React
Router process can retain an older `react-dom` version and produce a misleading
SSR `useContext` failure even though the workspace install is now consistent.

Smoke-test the actual origins selected for the run:

```bash
curl -k -o /dev/null -w '%{http_code}\n' https://api.hominem.localhost/
curl -k -o /dev/null -w '%{http_code}\n' https://web.hominem.localhost/tasks
curl -k -o /dev/null -w '%{http_code}\n' https://career.hominem.localhost/
curl -k -o /dev/null -w '%{http_code}\n' https://finance.hominem.localhost/
```

The Web `/tasks` endpoint returning `302` is expected when the browser is not
authenticated; it proves the Web server and auth redirect are reachable.
When using the fixed-port Browser harness, use `http://localhost:4040` and
`http://localhost:4445` instead and do not mix the two origin sets in one run.

For authenticated Playwright runs, prepare the stable disposable session in
the same shell that starts Playwright:

```bash
eval "$(pnpm --filter @hominem/api --silent e2e:setup 2>/dev/null | grep 'export ')"
pnpm --filter @hominem/web test:e2e --project=web
```

The Playwright auth setup requires `E2E_SESSION_COOKIE`; skipped scenarios must
retain their exact harness limitation in the evidence rather than being
counted as passing.

Because portless gives each app its own subdomain (`api.hominem.localhost`,
`career.hominem.localhost`, `finance.hominem.localhost`, `web.hominem.localhost`) rather than just a
different port on the same host, the hosted-login session cookie needs
`services/api`'s `AUTH_COOKIE_DOMAIN=hominem.localhost` (see `.env.example`) to be
shared across them via Better Auth's cross-subdomain cookies — without it,
login appears to succeed but the other apps never see the session and bounce
back to `/login`. See the header of `services/api/src/auth/better-auth.ts`
for the full cookie-domain mechanism.

`services/api`'s hosted login page uses Vite for its browser assets. In local
development, Vite runs in middleware mode inside the API process, so HMR is
available at the same Portless origin as the Hono routes. Production builds
emit content-hashed assets plus a manifest under `dist/public`; no generated
CSS or browser bundle is committed. `pnpm build --filter=@hominem/api...`
builds those assets before bundling the API.

## Iteration loops

These scoped commands are for iterating. They do not replace the completion
gate below.

1. `pnpm install`
2. `pnpm --filter @hominem/api dev`
3. `pnpm test --filter=@hominem/api...`

When working on the API or shared backend code, run the fuller API validation
lane instead:

1. Start the local test services you need.
2. `pnpm lint --filter=@hominem/api...`, `pnpm typecheck --filter=@hominem/api...`, `pnpm build --filter=@hominem/api...`, `pnpm test --filter=@hominem/api...`
3. `pnpm build` for a full workspace build when needed

For Omiro work, use the app bootstrap loop in
[apps/omiro/README.md](../../../apps/omiro/README.md):

1. First run or native/config change: `just mobile rebuild`
2. Everyday JavaScript/TypeScript work: `just mobile run`
3. Focused validation: `just mobile check`

## Canonical commands

- `pnpm install` — install dependencies and prepare the repo toolchain
- `pnpm run check` — the validation gate (`check:dts`, lint, build, typecheck, test via turbo); also run `pnpm format:check`
- `pnpm dev` / `pnpm typecheck` / `pnpm build` / `pnpm test` — run for every package, or scope with `--filter=@hominem/<pkg>...`
- `pnpm format` — apply formatting across the repo
- `pnpm lint` / `pnpm lint:fix` — lint the repo, or lint and apply fixes
- `just db backup` — timestamped SQL backup of the dev database in `~/.hominem/`
- `just db migrate [test]` — apply database migrations
- `just db codegen` — regenerate database types against the caller's `DATABASE_URL`
- `pnpm --filter @hominem/api merge-user-data` — dry-run-first, insert-only local-to-production user-data merge (see below)
- `just mobile <action>` — Omiro run, rebuild, check, Maestro, and OTA commands. Omiro releases are built and uploaded locally; see the `omiro-release` skill
- `cd ~/Developer/infra/foundation && just up` / `just health` / `just down` — local infrastructure, including the OTLP Collector and Jaeger

## Completion gate

Scoped commands are for iteration. Before reporting any change complete, run
the full gate from the root [AGENTS.md](../../../AGENTS.md) ("Full validation"
and "Existing failures"): `pnpm run check` plus `pnpm format:check`, or the same
checks scoped with `--filter=@hominem/<package>...` so dependents are included.
Never use a filter to skip a check, and fix failures you did not cause.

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

This plans a merge without writing to either database. Requires
`SOURCE_DATABASE_URL` and `TARGET_DATABASE_URL`; resolves one user in each
database; verifies the complete Goose history and app schema fingerprint;
writes a permission-restricted manifest under
`~/.hominem/user-data-merges/`.

Only after reviewing that manifest, run with `--apply --yes`. The tool then:

- creates a production `pg_dump` backup beside the manifest,
- inserts rows atomically, never updates or deletes production data,
- aborts on any non-identical primary-key or unique-key collision,
- excludes `app.ai_usage_events` and every `app.purchase_*` table.

For Fly, use a temporary proxy as `TARGET_DATABASE_URL`
(`postgresql://postgres:<password>@localhost:15432/hominem`), then close it
after the command finishes:

```bash
fly proxy 15432:5432 -a "$FLY_DB_APP_NAME"
```

## Development rules

- Use `just` and the root `pnpm` scripts as the repository command interface. Package scripts are Turbo implementation details, not contributor instructions.
- Iterate with scoped commands (`pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm test`, scoped with `--filter=@hominem/<package>...`), then run the full completion gate before calling the work done.
- The monorepo resolves types through compiled declaration contracts, not source. Package `exports` `types` conditions point at `build/`, and declaration emit is a types-only artifact. Run `pnpm dev:types` alongside `pnpm dev` when editing shared types: composite packages are watched via `tsrs -b`, while the API/RPC boundaries use declaration-only emit watchers. Runtime (tsx, metro, vite) runs from source and is unaffected. If a type change ripples further than one hop, restart the TypeScript server (in VS Code, which runs tsrs through the recommended "TypeScript 7" extension: "TypeScript 7: Restart Server"). See the top comment in `tsconfig.base.json` for the model, why the watcher is shaped the way it is, and what else was tried to speed up type-checking.
- Published shared packages expose compiled artifacts. Local development may use source aliases for hot reload, but CI, deployables, EAS, and external consumers must use the same compiled public exports.
- Keep the shared UI package registry-resolved in manifests and lockfiles. Use `just ui link [path]`, `just ui status`, and `just ui unlink` for a reversible local source link. Never commit the local path.
- Use the same Node and pnpm versions in local development, CI, Docker, Fly, and EAS. A version mismatch is a defect.
- `@hominem/env` defines shared environment-variable behavior. Framework prefixes adapt a variable for a runtime; they must not give it a second meaning.
- Redact secrets from logs. Use a safe identifier instead of a raw third-party URL when one is available.

## Deployment rules

Each production service must have one deployment authority. A Fly app deployed by a
GitHub workflow must not also be deployed by hand outside an incident.

A deployment target is identified by this set of values:

```text
repository + logical service + Fly app name
+ checked-in configuration path + triggering workflow
```

An accepted upload does not prove that deployment succeeded. Automation must
verify the resolved target and the final remote deployment state.

Omiro's mobile delivery, release, and app-specific implementation notes are
documented in [the Omiro README](../../../apps/omiro/README.md). General
repository and deployment rules remain here.

## Environment variables

- **Dev Database**: `DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5434/hominem"`. Set `DATABASE_URL` explicitly for every command rather than relying on a default.
- **Test Database**: one per checkout. `just db test-url` prints it (see the `hominem-database` skill).
