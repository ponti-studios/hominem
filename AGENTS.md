# Agent rules

This file is the authority for working in this repo. Nested `AGENTS.md` files
([apps/omiro](apps/omiro/AGENTS.md), [services/api](services/api/AGENTS.md)) add detail for their
own trees and must not repeat or contradict this one.

## Decision authority

The user is the product manager and software architect.

- Don't invent, infer or quietly pick product behavior, information architecture, navigation
  hierarchy, route ownership or platform architecture.
- Don't add, remove or move root destinations, change information architecture, or reinterpret a
  design reference without explicit approval.
- Treat the docs and code comments as authoritative. If the user wants something that goes against
  them, get explicit approval first, then update the docs before you implement.
- Never rewrite a doc to justify a choice the user didn't approve. Mark unresolved decisions
  `OPEN — USER DECISION REQUIRED`.
- If the approved architecture can't be expressed with the chosen library, report the constraint
  and the alternatives. Don't pick one.

## Working rules

- YAGNI. Prefer the one-liner.
- `apps/omiro` is Apple-only. No Android or web fallbacks.
- You may start local dev services (Expo/Metro, `pnpm dev`, the API, workers, databases, Docker) to
  test or verify a change. `api` and `web` run behind the [portless](https://github.com/vercel-labs/portless)
  proxy under `pnpm dev`, so each worktree gets stable `https://<name>.hominem.localhost` URLs and
  they never fight over ports. A fresh worktree needs its git-ignored `.env` files bootstrapped
  first, and the proxy needs a root-owned launchd service installed once (`sudo pnpm exec portless
  service install`). Ask the user before asking them to run anything with `sudo`. The
  `hominem-development` skill covers all of it; read it before saying a service "won't start" in a
  new worktree.
- For smoke checks, remember there are two kinds of local URL: fixed ports (`http://localhost:4040`
  for the API, `:4445`) and portless (`https://api.hominem.localhost`, `https://web.hominem.localhost`).
  An unauthenticated web `302` to the hosted login is normal, not a failure.
- **Database work** (`packages/db` schema, migrations, repository methods, direct DB access): load
  the `hominem-database` skill first. After any schema or migration change, run `just db migrate`
  (and `just db migrate test` if a test DB is up), then `just db codegen`, against the databases
  that are already running.
- **Web auth:** the web app redirects unauthenticated browsers to the API's hosted login. Browsers
  use the public API URL, server-side auth and data calls use the private one in production. The
  rules live in the header of `services/api/src/auth/better-auth.ts`. After changing auth config or
  the web/API deployment topology, run the `hominem-auth-production-verify` skill. Production app
  and route inventory is in the private Notion operations reference.
- **Evidence:** a change isn't complete until it meets the `hominem-evidence` skill's standard. Run
  that checklist before you say it's done.
- `pnpm run check` runs `pnpm install --frozen-lockfile` first, so a lockfile or catalog change
  can't leave checks running on stale `node_modules`. Ad-hoc dev and browser verification still
  need a manual install and an SSR restart, because a stale process can load mismatched React
  versions and fail during SSR even when the install is correct.

## Validation

- **Full gate, every time.** Before reporting any change complete (code, config, tests, or docs
  that affect them), run the whole gate for every affected package and its dependents: tests,
  typecheck, lint and format (`pnpm run check`, plus `pnpm format` and `pnpm format:check`). Scope
  with `--filter=@hominem/<package>...` only to include dependents, never to skip checks. Don't wait
  to be asked and don't swap in a focused test run.
- Format every changed file before an edit counts as finished, and run lint and tests as you go
  instead of saving them for the commit. Docs-only changes still get their formatting and a
  link/read-through check.
- If a check can't run (missing build, service or env), fix the cause (build the package, start
  the service per the `hominem-development` skill) and run it. Only if it truly can't be made to
  run, say exactly which check you skipped and why. Never call work done or verified otherwise.
- **Existing failures are yours.** Failing tests, type errors, lint warnings, formatting drift and
  unloadable suites get fixed whether or not you caused them. Don't call them "pre-existing" or
  "out of scope" without checking. Fix them in the same change (a separate conventional commit if
  that keeps the diff reviewable). Stop and ask only when the fix needs a decision reserved to the
  user, or a destructive or outward-facing action, and then report the failure and why you stopped.
- A passing test proves behavior only at its own boundary. Record evidence honestly.

## Repo map

pnpm monorepo, orchestrated by Turbo.

- `apps/omiro`: Expo iOS app and Watch companion. See [apps/omiro/AGENTS.md](apps/omiro/AGENTS.md).
- `apps/web`: React Router web app. Finance and Career are sub-apps (`app/modules/<domain>`,
  `/finance/*`, `/career/*`). The contract is in the header of `apps/web/app/domains.tsx`.
- `services/api`: Hono HTTP server and BullMQ workers. See [services/api/AGENTS.md](services/api/AGENTS.md).
- `services/evals`, `services/proactivity`: promptfoo evals, and the proactive evaluation engine.
- `packages/db`: Postgres, Kysely, Goose migrations (`hominem-database` skill).
- `packages/auth` (`@ponti-studios/auth`): server-side session verification and identity types for
  apps outside this workspace that trust Hominem's Better Auth deployment.
- `packages/rpc`, `chat`, `env`, `ai`, `storage`, `queues`, `telemetry`, `utils`, `cli` and the
  rest are shared libraries. `packages/hominem-auth` and `waveform-react-native` are Swift/native packages Omiro uses. The
  Watch app's logic is a local Swift package in `apps/omiro/watch/OmiroWatchCore`.
- `justfile` and `just/*.just`: the public command interface. Run `just --list` for the modules.
- `.agents/skills`: runbooks. Each one is symlinked into `.claude/skills`, so when you add a skill
  also run `ln -s ../../.agents/skills/<name> .claude/skills/<name>`. A runbook with a companion
  decision doc names it inside its own `SKILL.md`.

`@ponti-studios/ui` is the published Ponti Studios UI package (GitHub Packages, scope mapped in the
committed `.npmrc`, token in your user `~/.npmrc`). Don't copy its source into this repo. To move a
component into it, follow `.agents/skills/hominem-development/references/component-extraction.md`.

## Commands

Use `just` for its domain modules (`analysis`, `billing`, `db`, `deploy`, `diagnostics`, `evals`,
`mcp`, `mobile`, `ui`, plus `just otp <email>` for a manual dev login). Use `pnpm` for dev, lint,
format, typecheck, build, test and the pre-push gate. Package scripts are internal Turbo
primitives, so prefer the `justfile` recipes as the public interface.

```bash
pnpm run check                      # check:dts, lint, build, typecheck, test (turbo, with DATABASE_URL set)
pnpm format && pnpm format:check
pnpm test --filter=@hominem/api...  # the trailing ... includes dependents
pnpm --filter @hominem/api dev
just db migrate && just db codegen
just db backup
```

Omiro verbs: `just mobile setup | doctor | sim | run | rebuild | check | e2e | maestro`. The shared
studio conventions are in the `studio-dev` skill; refresh installed skills with `just studio-update`.

## Code style

- **oxlint** with `--deny-warnings` in every package: a warning fails `lint` like an error. Fix it,
  never suppress it. `typescript/no-explicit-any` is an error.
- **oxfmt**: single quotes, imports sorted ascending and case-insensitively. Run `pnpm format`
  before an edit is done.
- If a function only calls another function, write `() => name(args)` and skip the braces.
- **Never hand-write an RPC output type and cast `response.json()` to it.** Derive it from the live
  route with `InferResponseType` / `InferRequestType` from `hono/client` against `HonoClient`
  (`packages/rpc/src/core/api-client.ts`), like `packages/rpc/src/types/chat.types.ts` and
  `tasks.types.ts`. That ties the type to the route so a rename fails typecheck instead of
  drifting, and `response.json()` is already typed so no cast is needed.
- **After adding or changing a `services/api` route or schema, run `pnpm --filter @hominem/api
  build`, not just `typecheck`,** before touching `apps/web` or `packages/rpc`. `HonoClient` and
  `AppType` resolve against the committed `services/api/build/rpc/app.d.ts`, not live source, so a
  clean API typecheck tells you nothing about whether the frontend can see your new route.

## Architecture rules

- Web is the platform surface. Tasks, Collections, Finance and Career are sub-apps inside
  `apps/web`, not separate deployments. A sub-app renders and calls the API. It never imports
  `@hominem/db`, `@hominem/queues`, `@hominem/storage` or a `*-services` package. Omiro reaches
  data only through `@hominem/rpc`.
- The API owns identity. Global auth middleware resolves it before routing, and protected routes
  reject requests without it. `/api/auth` routes are the exception: they call Better Auth directly.
- The API exports `@hominem/api/types`, `@hominem/api/career` and `@hominem/api/finance` as type
  contracts. Clients consume them with no runtime dependency on the API.
- Only server-owned code imports `@hominem/db`. Generate types with `just db codegen`, never by
  hand. Validate all external input at runtime, and parse API responses before changing client state.
- Collections are neutral containers for any supported entity type, with no domain-specific kind.
  Tasks and their scheduling intent live in Omiro's database. Calendar events are device-only
  EventKit data and are never mirrored to the server.
- Career: engagements are work history (employment, contract, freelance, volunteer, other).
  Portfolio projects are separate records linked through `career_project_engagements`. A company the
  user wants to work for is an application with status `WISHLIST`, not an engagement.

## Testing

- Use the lowest test level that can observe the behavior and control its dependency. Don't reach
  for end-to-end just because the result shows up in a client.
- Mock at the nearest boundary that controls the behavior. A client test that needs a status,
  delay, malformed payload or recovery response uses MSW in the client test. Never add `TEST_MODE`
  branches, fake server modes or API-only mock handlers to make a client E2E test possible.
- A real E2E test uses the real wired system: real Postgres, Redis and workers, and real client,
  API and transport processes. Only costly, side-effecting or nondeterministic vendors (LLM,
  payments, maps) may be mocked, at their outbound network boundary, never with test branches in
  app code.
- Clients must be testable alone. A React or Expo screen supports full interaction tests with no
  Hono API, database or worker, using MSW (browser or jsdom for components, Node `setupServer` for
  SSR loaders).
- Levels: unit for pure logic, reducers and parsers. Component or hook tests with MSW for loading,
  latency, empty data, errors and retries. API integration for routes, services, persistence,
  authorization and provider adapters. Playwright or Maestro for navigation, auth wiring,
  hydration, device APIs, layout, accessibility, real streaming and a few critical journeys.
- Before approving an E2E test, ask whether it really needs forced errors, delays, malformed
  payloads or races (use MSW or an API integration test) or mock flags inside the API (move the
  mock to the client boundary). Keep true E2E tests few.
- All tests use the test database. Automated tests never call live third-party production
  endpoints. Vendor contract checks run separately, on a schedule or on demand, against staging.
- **Authenticated tests** use `test@hominem.localhost`. The `hominem-auth-e2e` skill has the helpers.
  Never use a personal account, and never send this identity or its OTP to production. Multi-user
  tests may create extra synthetic accounts, with the stable one as the main actor. Unit tests with
  mocked auth can use isolated fixture identities.

## Git, PRs and Linear

- Branches: `feature/<name>`. One Linear issue per
  branch off `main`, one pull request per issue. PRs are squash-merged.
- Every commit follows Conventional Commits. Load the globally installed
  `engineering-workflows/references/kernel-git-commit/WORKFLOW.md` guidance before staging,
  committing or pushing, and follow it exactly.
- PR titles are `[PON-123] <title>`: the issue ID, then a plain sentence of five words or fewer.
  No `fix(scope):` prefix.
- PR descriptions start with a Markdown link to the issue,
  `[PON-123](https://linear.app/ponti-studios/issue/PON-123/<slug>)`. Use
  [.github/pull_request_template.md](.github/pull_request_template.md).
- Since titles have no prefix, give the squash commit its own subject when merging:
  `gh pr merge <number> --squash --subject "fix(finance): <summary> (#<number>)"`.
- CI: `main` requires `linear-issue` and `required-checks`. `required-checks` always runs, waits
  for every other workflow the push started (the path-filtered `validate-*` ones), and fails if any
  failed. After re-running a failed workflow, re-run `required-checks` too.

### Linear issue format

Work tracking lives in Linear (team `ponti studios`, project matching the area, child issues for
steps), including decisions about things not built yet. Once something ships, the lasting design
goes into code comments on the owning file. Don't keep a local copy of an issue. Every description
follows this template, and it describes the present: rewrite it, never append.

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

- Never open an issue just to make a decision. Add it as an unticked box under "Decisions" in the
  issue it affects, then tick it and write the answer. Each decision lives once, on the lowest
  issue that covers the work it limits.
- Never use Linear comments. Everything that would go in one (test results, progress logs,
  findings, the old text of anything you remove) goes in the description's Agent notes. Fold any
  comment you find into the Agent notes and delete it.
- Drop any empty section. Stay under 150 words above the agent notes. A bug adds "Steps to
  reproduce" under the goal.
- A group issue (one with sub-issues) keeps only the goal, requirements and decisions. Sub-issues
  have no "Requirements". Don't list sub-issues or PRs, since Linear shows them.
- If an issue's work ships in another issue's PR, move its contents (unfinished items included)
  into that issue and delete it, after confirming the list with the owner.

| Moment                                       | Update                                                                                   |
| -------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Work starts                                  | Add "Now", dated today (UTC)                                                             |
| The owner decides something                  | Add it to "Decisions" before writing code that relies on it, replacing what it overrides |
| Something blocks the work                    | Say what in "Now"                                                                        |
| A pull request is opened or gets new commits | Say what's left in "Now", re-date it, and tick proven "Done when" items                  |
| The work is merged and finished              | Delete "Now"                                                                             |

The `linear-issue` check fails a PR whose issue breaks the template or has a "Now" dated before its
latest commit. After updating the issue, re-run it. The daily `linear-audit` workflow runs
`node scripts/check-linear-issue.mjs --audit` over every open issue (template, stale "Now", groups
out of step with sub-issues, dead links). Both need a read-only `LINEAR_API_KEY`, and neither can
tell whether the text is true.

## Documentation

- Docs live with the code: TSDoc, header comments on the owning file, MCP tool descriptions and
  tests. Don't add a top-level `docs/` directory, and don't add READMEs beyond setup.
- Write current rules and invariants, not incident stories or task lists. Git keeps the history.
- When a rule changes, update the comment or test that states it in the same change.

## Adding a package, app or service

**Type-only imports don't get a `workspace:*` dependency.** If you only
`import type { X } from '@hominem/y'`, leave `@hominem/y` out of `package.json`. Turbo builds its
task graph from `package.json` edges and can't tell an import is type-only, so one `import type`
once dragged another package's whole build, test, lint and typecheck into every consumer's CI
scope. Add a `paths` alias in your own `tsconfig.json` pointing at the emitted declaration, never
at source:

```json
"paths": {
  "@hominem/api/types": ["../../services/api/build/rpc/app.d.ts"]
}
```

Keep it in step with the `exports` map in `services/api/package.json`. `packages/rpc`, `apps/omiro`
and `apps/web` all do this. The reasoning (declarations, never source) is in the header of
`tsconfig.base.json`.

**A new package used at runtime by other packages:**

1. `tsconfig.json`: `rootDir: "src"`, `outDir: "./build"`, `tsBuildInfoFile:
   "./.cache/tsconfig.tsbuildinfo"`. Always package-local, never a shared cross-package `.cache/`,
   because Turbo can't safely cache outputs outside a package's own directory.
2. Add a `references` array that mirrors your real `package.json` dependencies exactly (only other
   composite library packages).
3. Add `"build": "tsc -p tsconfig.json"` if it's missing. Your `references`, and anything
   referencing you, need real declaration output or `tsc --noEmit` fails with "Output file has not
   been built from source file".
4. Register yourself in the root `tsconfig.json` `references`, but only if `outDir` is set. A
   referenced project with no `outDir` makes `tsc -b` ignore `noEmit` and write `.js` and `.d.ts`
   straight into `src/`.

**A package that infers types across other packages** (the Hono `typeof app` RPC pattern, like
`services/api` and `packages/rpc`): don't put it in the composite `references` graph, and give it no
`references` entries at all, even to an otherwise safe package. TypeScript's portable-type check
(`TS2883`) refuses to infer an exported type like `AppType` across a real composite boundary
without an explicit annotation, which breaks Hono's inference. A bare reference doesn't trigger it
today, but the zero-references rule is there to hold as the `AppType` contract evolves. Resolve
every dependency through plain source or `paths` (`composite: false`). `services/api` and
`packages/rpc` both use a `paths` override straight to `packages/chat/build/*.d.ts`.

**A new deployable app or service:**

1. `Dockerfile` (if it deploys via Fly or Docker): follow `services/api/Dockerfile` and
   `apps/web/Dockerfile`. `COPY` only `packages`, `services/api` (if you need its types), other
   workspace packages you import (for example `services/proactivity`) and your own directory,
   never `COPY . .`. Then `pnpm install --frozen-lockfile --filter @hominem/<name>...`. The
   workspace scan fails with `ENOENT ... scandir` if a workspace directory is missing, and the
   bundle resolves workspace imports through their `exports` `default` condition, which must stay
   on `src/` or the image has nothing to bundle.
2. `.github/workflows/validate-<name>.yml`, modeled on `validate-web.yml`. Set every env var your
   code and its transitive `@hominem/*` dependencies need in the job's `env:` block with fake test
   values (for example `DATABASE_URL` if you depend on `@hominem/db`, `BETTER_AUTH_SECRET` if
   anything in the chain really imports `services/api`). A missing one breaks CI with an
   `EnvValidationError` that doesn't look related. Set up with
   `./.github/actions/setup-pnpm-workspace`, which caches the pnpm store and `.turbo/cache`, shared
   by every `validate-*` workflow on a branch so core packages aren't rebuilt per workflow.
3. `deploy-<name>.yml` (if it deploys): trigger on `workflow_run: { workflows: [validate-<name>] }`.
   The workflow's `name:` field, not the filename, must match exactly. Renaming a `validate-*`
   workflow silently breaks the deploy trigger.

## Build and type-checking notes

- `turbo.json`'s `typecheck` task depends on `^build`, so a package's composite dependencies are
  built (and cached) before it typechecks.
- `assumeChangesOnlyAffectDirectDependencies` in `tsconfig.base.json` is editor-only (tsserver). A
  benchmark didn't show a measurable benefit, and it stays as a deliberate documented tradeoff.
  Anything that doesn't extend the shared `tsconfig.profiles/*` chain, like `apps/omiro` (which
  extends `expo/tsconfig.base`), has to set the flag itself.
- The type-resolution rules (declarations never source, zero `references` on inference-boundary
  packages, what not to retry) are at the top of `tsconfig.base.json`.
