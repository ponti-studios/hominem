## Rules

- Follow YAGNI (You Aren't Gonna Need It) principle and one-liner solutions whenever possible.
- `Git` commits must follow the Conventional Commits standard (see Git conventions below).
- `apps/omiro` should only support Apple devices. Do not add fallbacks for other platforms such as Android.
- Agents may start local dev services (Expo/Metro, `pnpm dev`, the API, workers, databases, Docker containers, etc.) when needed to test or verify a change. `api`/`web`/`career`/`finance` run through the [portless](https://github.com/vercel-labs/portless) proxy under `pnpm dev` (stable `https://<name>.hominem.localhost` URLs instead of fixed ports, which lets the same app run from multiple worktrees at once without a port collision — the extra `hominem` label is there because browsers drop a cookie set for bare `Domain=localhost`), and a fresh worktree needs its git-ignored `.env` files bootstrapped first. The proxy itself needs a root-owned launchd service installed once (starts at boot, restarts itself) via `sudo pnpm exec portless service install` — confirm with the user before asking them to run anything with `sudo`. See the `hominem-development` skill for that setup and how to run services — read it before telling the user a service "won't start" in a new worktree.
- **`packages/db` work (schema/migration changes, repository methods, or direct database access) loads the `hominem-database` skill first (its Connections section covers ports and the read-only prod proxy).** The skill covers migration/codegen mechanics, the repository/DTO boundary, and ownership-scoped mutations. After any schema/migration change, run `just db migrate` (and `just db migrate test` if a test DB is running) then `just db codegen` against the already-running local dev/test databases.
- **Full validation, every time, no exceptions**: before reporting any change complete (code, config, tests, or docs that affect them), run the full gate for every affected package and its dependents, not just the files you touched: the full test suite, typecheck, lint, and format (`pnpm run check`, plus `pnpm format` / `pnpm format:check`; scope with `--filter=@hominem/<package>...` only to include dependents, never to skip checks). Do not wait to be asked, and do not substitute a focused test run. If a check cannot run (missing build, service, or env), fix the cause — build the package, start the service per the `hominem-development` skill — and run it. Only if it truly cannot be made to run, say exactly which check was skipped and why; never describe work as done or verified otherwise.
- **Every change gets formatting, lint, and tests**: for every code or configuration change, format the changed files before considering the edit finished, run lint and the relevant test suite for every affected package and its dependents, and do not defer these checks until a commit or PR. Documentation-only changes still get their applicable formatting and link/read-through checks. The full validation rule above remains required before reporting completion.
- **Existing failures are your problem**: failing tests, type errors, lint warnings, formatting drift, and unloadable suites are yours to fix whether or not your change caused them. Do not dismiss them as "pre-existing", "unrelated", or "out of scope", and do not assume that without checking. Fix them in the same change (as a separate conventional commit if it keeps the diff reviewable). Stop and ask the user only when a fix requires a decision reserved to them under Decision authority, or a destructive/outward-facing action; then report the failure and why you stopped.
- **Evidence**: A change is not complete until it meets the `hominem-evidence` skill's standard. Run that skill's checklist before reporting a change complete.
- **Web auth**: The active Web surface redirects unauthenticated browsers to the hosted API login. Browser traffic uses the public API, while server auth/data calls require a private API URL in production. Check the private Notion operations reference for production app and route inventory. Development and production use the same cookie mechanism with different env values. The rules are in the header of `services/api/src/auth/better-auth.ts`. After changing auth config or the active Web/API deployment topology, run the `hominem-auth-production-verify` skill.
- **Runbook skills**: `.agents/skills/` holds operational runbooks alongside app skills. A runbook skill that has a companion decision doc names that doc inside its own `SKILL.md` — the doc holds the "why", the skill holds the "how". Look there rather than expecting a list of pairings here; a list like that only goes stale. Each skill in `.agents/skills/` is symlinked into `.claude/skills/` so Claude Code can load it by name; add the symlink (`ln -s ../../.agents/skills/<name> .claude/skills/<name>`) when you add a skill.
- `pnpm check` syncs dependencies first (`precheck` runs `pnpm install --frozen-lockfile`), so a lockfile or catalog change can't leave checks running against stale `node_modules`. Ad-hoc dev and browser verification still need a manual install plus an SSR restart. A stale running process can load mismatched React versions and fail during SSR even when the installed workspace is correct.
- For local smoke checks, distinguish fixed-port services (`http://localhost:4040` / `:4445`) from Portless services (`https://api.hominem.localhost` / `https://web.hominem.localhost`). Do not treat an unauthenticated Web `302` to hosted login as a service failure.

## Decision authority

- The user is the product manager and software architect. Do not invent, infer, or silently select product behavior, information architecture, navigation hierarchy, route ownership, or platform architecture.
- Do not introduce, remove, or relocate root destinations; alter information architecture; or reinterpret a design reference without explicit user approval.
- Treat the documentation as authoritative. If the user wishes to do something that will go against the documentation, ask them for explicit approval. If they confirm, update the relevant documentation before proceeding with the implementation.
- Never rewrite documentation to justify your own implementation choices that the user did not approve. Mark unresolved decisions as `OPEN — USER DECISION REQUIRED`.
- If implementation work reveals that the approved architecture cannot be expressed with the chosen library, report the constraint and alternatives without selecting one.

## Repo structure

pnpm monorepo orchestrated with Turbo. Key directories:

- `apps/omiro` — Expo/React Native iOS app (Apple-only; no Android fallbacks). See [apps/omiro/AGENTS.md](apps/omiro/AGENTS.md).
- `apps/web` — the platform React Router web app. Finance and Career are sub-apps here (`app/modules/<domain>` + `/finance/*`, `/career/*`); the contract is in the header of `apps/web/app/domains.tsx`.
- `services/api` — Hono HTTP + BullMQ worker. See [services/api/AGENTS.md](services/api/AGENTS.md).
- `packages/db` — PostgreSQL + Kysely + Goose migrations. See the `hominem-database` skill.
- `packages/auth` — Better-auth (passkeys + OTP)
- `packages/ai` — OpenRouter integration
- `justfile` and `just/*.just` — the repository command interface and its domain modules

## Commands

Use `just` for its domain modules (`otp`, `db`, `deploy`, `diagnostics`, `evals`, `mcp`, `mobile`, `ui` — run `just --list` for the current set); use `pnpm` for dev/lint/format/typecheck/build/test and the full pre-push gate. Scope any pnpm task with `--filter=@hominem/<package>...`. Package scripts are internal Turbo primitives. Use the `justfile` recipes as the public command interface.

- `pnpm run check`: Runs full pre-push validation (check:dts → lint → build → typecheck → test via turbo, with `DATABASE_URL` set)

## Authenticated Testing

- Use `test@hominem.localhost` as the stable identity for local browser, manual, and end-to-end tests that need an authenticated user. The `hominem-auth-e2e` skill provides the supported auth helpers.
- Never use a personal account for testing or send this test identity or its OTP to production.
- Multi-user tests may create additional synthetic test accounts when distinct identities are required; keep the stable test account as the primary actor where possible.
- Unit tests with mocked auth can use isolated fixture identities.

```bash
pnpm --filter @hominem/api dev
pnpm test --filter=@hominem/api...
pnpm test --filter=@hominem/omiro...
pnpm format
pnpm run check
just db backup
just db migrate
```

## Code style

- Linter: **oxlint**, run with `--deny-warnings` in every package, so a warning fails `lint` exactly like an error — fix it, never suppress it or leave it. `typescript/no-explicit-any` is an **error**, not a warning
- Formatter: **oxfmt** — single quotes, imports sorted ascending case-insensitively
- Run `pnpm format` to apply formatting before any edit is considered done
- If a function only calls a function use `() => <function name>(<args>)` style instead of unnecessary curly braces
- **Never hand-write a `packages/rpc/src/types/*.ts` output type and then cast a hook's `response.json()` to it with `as Promise<X>`.** Derive the type from the live route instead, with `InferResponseType`/`InferRequestType` from `hono/client` against `HonoClient` (`packages/rpc/src/core/api-client.ts`), e.g. `type _FooEndpoint = HonoClient['api']['foo']['$get']; export type FooOutput = InferResponseType<_FooEndpoint, 200>;` — see `packages/rpc/src/types/chat.types.ts` or `tasks.types.ts` for the pattern. This keeps the type wired to the actual route (renames/shape changes fail typecheck instead of silently drifting) and needs no cast at the call site, since `response.json()` is already correctly typed. A hand-written duplicate type is always the wrong fix here, no matter how closely it mirrors the zod schema.
- **After adding or changing a `services/api` route or schema, run `pnpm --filter @hominem/api build` — not just `typecheck` — before touching `apps/web`/`packages/rpc`.** `packages/rpc`'s `HonoClient`/`AppType` resolve against the committed `services/api/build/rpc/app.d.ts`, not live source, so `services/api` typechecking clean tells you nothing about whether the frontend can see your new route yet. Skipping this step surfaces as a confusing "property doesn't exist on client" error in the frontend that has nothing to do with the frontend code.

## Git conventions

- Branch naming: `feature/<name>`
- PR merge: squash commit
- Every commit must follow the Conventional Commits standard. Load the globally installed `engineering-workflows/references/kernel-git-commit/WORKFLOW.md` guidance before staging, committing, or pushing, and follow its workflow exactly.
- One Linear issue per branch off `main`, and one pull request per issue.
- Pull request titles are `[PON-123] <title>`: the Linear issue ID, then a plain sentence of at most 5 words. No Conventional Commits prefix such as `fix(finance):` in the title.
- Pull request descriptions start with a Markdown link to the Linear issue, `[PON-123](https://linear.app/ponti-studios/issue/PON-123/<slug>)`. Use [.github/pull_request_template.md](.github/pull_request_template.md).
- Because titles carry no prefix, give the squash commit its own Conventional Commits subject when merging: `gh pr merge <number> --squash --subject "fix(finance): <summary> (#<number>)"`.

## Documentation

- Documentation lives with the code: TSDoc, header comments on the owning file, MCP tool descriptions, and tests. Do not add a `docs/` directory, and do not add area READMEs beyond setup.
- Moving a component into `@ponti-studios/ui`: follow `.agents/skills/hominem-development/references/component-extraction.md`.
- Write current rules and invariants, not incident narratives or temporary task lists. Git history preserves history.
- **Work tracking lives in Linear.** Tasks, plans, status and step-by-step notes go in Linear (team `ponti studios`, project matching the area; child issues for steps). So do decisions about things not built yet: outline them in the issue that owns the work, so engineers know what to build. Once it ships, the durable design goes into code comments on the owning file. Do not keep a local copy of a Linear issue.
- Update the comment or test that states a rule in the same change when that rule changes.

## Linear issues

Every description follows this template. It shows the present: rewrite it, never append.

```markdown
**Goal:** What someone can do once this is finished. One or two sentences.

## Done when

- [ ] Something you can observe or test

## Now (YYYY-MM-DD)

- Where it stands, what's next, what's blocking. Three bullets at most.

## Decisions

- [ ] A question still to be decided.
- [x] A choice already made that still limits the open work. Plain words, no codes.

+++ Agent notes

Code pointers and technical detail.

+++
```

- Never open an issue just to make a decision. Add it as an unticked box under "Decisions" in the issue it affects, then tick it and write the answer.
- Never use Linear comments. Everything that would go in one goes in the description's Agent notes, and nothing is posted as a comment. That covers test results, progress logs, findings, and the old text of anything you remove from the description. Fold any comment you find into the Agent notes and delete it.
- Drop any section with nothing in it. Stay under 150 words above the agent notes. A bug adds "Steps to reproduce" under the goal.
- A group issue (one with sub-issues) keeps only the goal, requirements and decisions. It may give the goal its own "Goal" heading. "Requirements" lists what the finished result must do, and doesn't count toward the word limit. Sub-issues have no "Requirements".
- Test results and progress logs go in the Agent notes, not in comments. Don't list sub-issues or pull requests: Linear shows them.
- Each decision lives once, on the lowest issue that covers the work it limits.
- If an issue's work ships in another issue's pull request, move its contents into that issue, unfinished items included, and delete it. Confirm the list with the owner before deleting.

Update the issue at these moments:

| Moment                                       | Update                                                                                   |
| -------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Work starts                                  | Add "Now", dated today (UTC)                                                             |
| The owner decides something                  | Add it to "Decisions" before writing code that relies on it, replacing what it overrides |
| Something blocks the work                    | Say what in "Now"                                                                        |
| A pull request is opened or gets new commits | Say what's left in "Now", re-date it, and tick proven "Done when" items                  |
| The work is merged and finished              | Delete "Now"                                                                             |

The `linear-issue` check fails a pull request whose issue breaks the template or has a "Now" dated before its latest commit. After updating the issue, re-run the check. The daily `linear-audit` workflow runs `node scripts/check-linear-issue.mjs --audit` over every open Hominem issue: template, stale "Now", groups out of step with their sub-issues, and dead or outside-workspace links. Fix what it names. Both need a read-only `LINEAR_API_KEY`. Neither can tell whether the text is true.

## Adding a new package, app, or service

**Never add a `workspace:*` dependency for a type-only import.** If you only `import type { X } from '@hominem/y'`, do not list `@hominem/y` in `package.json`. pnpm/turbo build their task graph from `package.json` edges with no idea an import is type-only — a single `import type` turned into a real dependency once dragged another package's entire build/test/lint/typecheck into every consumer's CI scope. Instead, add a `paths` alias directly in your own `tsconfig.json` pointing at the emitted declaration, never at source (see the top comment in `tsconfig.base.json` — resolving another package's source instead of its `.d.ts` is exactly the failure class that document exists to eliminate):

```json
"paths": {
    "@hominem/api/types": [
        "../../services/api/build/rpc/app.d.ts"
    ]
}
```

Keep it in sync with whatever `services/api/package.json`'s `exports` map says that subpath resolves to. `packages/rpc`, `apps/omiro`, and `apps/web` all do this for `@hominem/api` — copy the pattern.

**New package used by other packages at runtime:**

1. `tsconfig.json`: `rootDir: "src"`, `outDir: "./build"`, `tsBuildInfoFile: "./.cache/tsconfig.tsbuildinfo"` — always package-local, never a shared cross-package `.cache/` path. Turbo can't safely cache outputs that escape a package's own directory.
2. Add a `"references"` array mirroring your real `package.json` dependencies exactly (only other composite library packages — see below).
3. Add a `"build": "tsc -p tsconfig.json"` script if you don't have one — required for your `references` (and anything referencing _you_) to resolve real declaration output instead of erroring with "Output file has not been built from source file" during `tsc --noEmit`.
4. Register yourself in the root `tsconfig.json`'s `references` array — but only if `outDir` is actually set. A referenced project with no `outDir` and `tsc -b` run from root will ignore `noEmit` and write generated `.js`/`.d.ts` straight into your `src/` tree (this happened while wiring this up — `packages/rpc` and `services/api` are deliberately excluded from the root graph for exactly this reason, since they're type-inference boundary packages, see below).

**Package that infers types across other packages (Hono `typeof app` RPC pattern, like `services/api`):**

- DO NOT wire it into the composite `references` graph even if its dependencies are composite
- DO NOT add a `references` entry to the package at all — not even a single one to an otherwise-safe package. TS's "portable type" check (`TS2883`) refuses to infer an exported type like `AppType` across a real composite project boundary without an explicit annotation, which defeats Hono's RPC type-inference pattern. A bare `references` entry (package itself still `composite: false`) does _not_ trigger TS2883 today — verified empirically for `services/api` → `packages/chat` (full `tsc --noEmit` clean) — but the zero-references rule exists to hold as the `AppType` contract evolves, not just for today's shape, so keep resolving every dependency via plain source/paths (`composite: false`, no `references`) regardless. `services/api/tsconfig.json` follows this, and so does `packages/rpc/tsconfig.json` — it carried a `references: [{ path: "../chat" }]` entry from 2026-08-25 until this was reconciled: dropped in favor of a `paths` override straight to `packages/chat/build/*.d.ts`, the same pattern `services/api` uses. See the top comment in `tsconfig.base.json` for the investigation and why declaration-contract resolution exists at all.

**New deployable app or service:**

1. `Dockerfile`, if it deploys via Fly/Docker: follow `services/api/Dockerfile` / `apps/web/Dockerfile` — `COPY` only `packages`, `services/api` (if you need its types), any other workspace package the app imports (for example `services/proactivity`), and your own app directory, never `COPY . .`, then `pnpm install --frozen-lockfile --filter @hominem/<name>...` (scoped install) before building. The workspace scan in that install fails with `ENOENT ... scandir` if a workspace directory is missing, and the bundle resolves workspace imports through their `exports` `default` condition, so that must stay on `src/` (see [docs/type-system.md](docs/type-system.md)) or the image has nothing to bundle. This keeps build time and context size flat as unrelated apps get added to the monorepo.
2. `.github/workflows/validate-<name>.yml`: model it on `validate-web.yml`. Set every env var your app _and its transitive dependencies_ actually require in the job's `env:` block with fake test values — including ones you don't obviously need yourself (e.g. `DATABASE_URL` if you depend on `@hominem/db`, `BETTER_AUTH_SECRET` if anything in your dependency chain imports `services/api` for real). Use `./.github/actions/setup-pnpm-workspace` for setup — it caches both the pnpm store and turbo's local cache directory (`.turbo/cache`), shared across all `validate-*.yml` workflows, so your new workflow reuses whatever core packages an earlier workflow already built/tested on this branch instead of rebuilding them from scratch. This is the main lever keeping CI time from growing linearly with app count — see "Build / CI" below.
3. `deploy-<name>.yml`, if it deploys: trigger on `workflow_run: { workflows: [validate-<name>] }`. The workflow **name** (the `name:` field, not the filename) must match exactly — renaming a `validate-*.yml` workflow silently breaks its deploy trigger with no error.
4. A new deployable app's CI workflow must set every env var required by its own code _and_ its transitive `@hominem/*` dependencies — missing one silently breaks CI with an `EnvValidationError`, not an obviously-related error message.

## Performance

### Build / CI

- The `.github/actions/setup-pnpm-workspace/action.yml` caches turbo's local `.turbo/cache` directory via `actions/cache`, shared across all validate workflows on a branch — this is what stops every workflow from redundantly rebuilding the same core packages.
- `assumeChangesOnlyAffectDirectDependencies` is set in `tsconfig.base.json` for tsserver editor responsiveness in this project-reference graph (ignored by `tsc`/CI, editor-only). Anything that doesn't go through the shared `tsconfig.profiles/*` chain — like `apps/omiro`, which extends `expo/tsconfig.base` directly — needs the same flag set explicitly in its own `tsconfig.json`. A targeted incremental-recheck benchmark did not reproduce a measurable benefit from this flag (see `tsconfig.base.json`); kept anyway since there's no evidence either way to justify reversing a documented, deliberate tradeoff.
- `turbo.json`'s `typecheck` task `dependsOn: ["^build"]` — a package's composite dependencies get built (and turbo-cached) before it typechecks, so referenced projects have real declaration output to resolve against.

### TypeScript type-checking

The type-resolution rules (declarations, never source; zero `references` on inference-boundary packages; what not to retry) are at the top of `tsconfig.base.json`.

## Architecture rules

- Web is the platform surface. Tasks, Collections, Finance and Career are sub-apps inside `apps/web`, not separate deployments. A sub-app renders and calls the API; it never imports `@hominem/db`, `@hominem/queues`, `@hominem/storage` or a `*-services` package. Omiro reaches data only through `@hominem/rpc`.
- The API owns identity. Global auth middleware resolves it before route handling and protected routes reject requests without it. `/api/auth` routes are the exception: they call Better Auth directly.
- The API exports `@hominem/api/types`, `@hominem/api/career` and `@hominem/api/finance` as type contracts. Clients consume them with no runtime dependency on the API. A type-only import creates no workspace dependency edge: use a local `paths` alias.
- Only server-owned code imports `@hominem/db`. Generate types with `just db codegen`, never hand-edit them. Validate all external input at runtime, and parse API responses before changing client state.
- Collections are neutral containers for any supported entity type, with no domain-specific kind. Tasks and their scheduling intent live in Omiro's database. Calendar events are device-only EventKit data and are never mirrored to the server.
- Career: engagements are work history (employment, contract, freelance, volunteer, other). Portfolio projects are separate records linked through `career_project_engagements`. A company the user wants to work for is an application with status `WISHLIST`, not an engagement.

## Testing rules

- Use the lowest test level that can observe the behaviour and control its dependency. Do not reach for an end-to-end test just because the result shows up in a client.
- Mock at the nearest boundary that controls the behaviour. A client test that needs a status, delay, malformed payload or recovery response uses MSW in the client test. Never add `TEST_MODE` branches, fake server modes or API-only mock handlers to make a client E2E test possible.
- A real E2E test uses the real wired system: real Postgres, real Redis and workers, real client, API and transport processes. Only costly, side-effecting or nondeterministic vendors (LLM, payments, maps) may be mocked, at their outbound network boundary, never with test branches in application code.
- Clients must be testable alone: a React or Expo screen supports full interaction tests with no Hono API, database or worker, using MSW (browser or jsdom for components, Node `setupServer` for SSR loaders).
- Levels: unit for pure logic, reducers and parsers; component or hook with MSW for loading, latency, empty data, errors and retries; API integration for routes, services, persistence, authorization and provider adapters; Playwright or Maestro for navigation, auth wiring, hydration, device APIs, layout, accessibility, real streaming and a few critical journeys.
- Before approving an E2E test, ask whether it needs forced errors, delays, malformed payloads or races (use MSW or an API integration test) or mock flags inside the API (move the mock to the client boundary). Keep true E2E tests few.
- All tests use the test database. Automated tests never call live third-party production endpoints. Vendor contract checks run separately, on a schedule or on demand, against staging.
- A passing test proves behaviour only at its own boundary. Record evidence honestly; completion and artifact rules are in the `hominem-evidence` skill.

## Monorepo

- The root `AGENTS.md` file is the primary authority for the repository. Nested `AGENTS.md` files add directory-scoped detail for agents working in those trees. These nested files must not duplicate or contradict these root rules.
- To work with the hominem database use the `.agents/skills/hominem-database` skill instead, since that skill is already the required entry point for any schema/migration/repository work there (see the `packages/db` rule above).

## Directory-scoped agent instructions

- [apps/omiro/AGENTS.md](apps/omiro/AGENTS.md) — Expo/EAS, navigation, mobile commands, Maestro/simulator evidence.
- [services/api/AGENTS.md](services/api/AGENTS.md) — Hono/BullMQ implementation rules, production authentication.
- `packages/db` — migrations, generated types, repository boundary. Covered by the `hominem-database` skill, not a nested `AGENTS.md`.

## Studio verbs

Studio repos share a convention (`.studio/STUDIO.md`, copied from the `studio-dev` repo; do not edit it here, run `just studio-update`). For Omiro the verbs are `just mobile setup | doctor | sim | run | check | e2e`.
