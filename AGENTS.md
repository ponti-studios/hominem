# Agent rules

This file is the authority for working in this repo. Nested `AGENTS.md` files
([apps/omiro](apps/omiro/AGENTS.md), [services/api](services/api/AGENTS.md)) add detail for their
own trees and must not repeat or contradict this one. Runbooks in `.agents/skills` hold the deeper
procedures; load the relevant one before working in its area.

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

- YAGNI. Prefer the one-liner. `apps/omiro` is Apple-only. No Android or web fallbacks.
- You may start local dev services (Expo/Metro, `pnpm dev`, the API, workers, databases, Docker) to
  test or verify a change. `api` and `web` run behind the portless proxy
  (`https://<name>.hominem.localhost`); worktree env bootstrap, the proxy install and service
  commands are in the `hominem-development` skill. Ask before telling the user to run anything with
  `sudo`.
- Smoke checks use local portless URLs (`https://api.hominem.localhost`,
  `https://web.hominem.localhost`) or fixed ports (`http://localhost:4040`, `:4445`); an
  unauthenticated web `302` to the hosted login is normal. Production web is
  `https://omiro.ponti.io`, deployed from `main` by `deploy-web` after `validate-web` passes.
- **Database work** (`packages/db` schema, migrations, repository methods, direct DB access): load
  the `hominem-database` skill first. After a schema or migration change, run `just db migrate` (and
  `just db migrate test` if a test DB is up), then `just db codegen` against the running databases.
- **Web auth:** unauthenticated browsers redirect to the API's hosted login. Browsers use the
  public API URL; server-side auth and data calls use the private URL in production. The rules live
  in the header of `services/api/src/auth/better-auth.ts`. After changing auth config or the
  web/API deployment topology, run `hominem-auth-production-verify`. Production app and route
  inventory is in the private Notion operations reference.
- **Evidence:** a change isn't complete until it meets the `hominem-evidence` skill's standard. Run
  that checklist before saying it's done.
- `pnpm run check` runs `pnpm install --frozen-lockfile` first. Ad-hoc dev and browser verification
  after dependency or catalog changes still need a manual install and an SSR restart, or a stale
  process can load mismatched React versions and fail during SSR.

## Validation

- **Full gate, every time.** Before reporting any change complete (code, config, tests, or docs
  that affect them), run `pnpm run check` plus `pnpm format && pnpm format:check` for every affected
  package and its dependents. Scope with `--filter=@hominem/<package>...` only to include
  dependents, never to skip checks. Iterate with scoped checks; don't substitute them for the gate.
- Format every changed file before calling the edit done; run lint and tests as you go. Docs-only
  changes still get formatting and a link/read-through check.
- If a check can't run (missing build, service or env), fix the cause and run it. Only if it truly
  can't run, say which check was skipped and why. Never call work done or verified otherwise.
- **Existing failures are yours.** Failing tests, type errors, lint warnings, formatting drift and
  unloadable suites get fixed whether or not you caused them, in the same change (a separate
  conventional commit if that keeps the diff reviewable). Stop and ask only when the fix needs a
  user-reserved decision or a destructive/outward-facing action, and report why you stopped.
- A passing test proves behavior only at its own boundary. Record evidence honestly.

## Repo map

pnpm monorepo orchestrated by Turbo.

- `apps/omiro`: Expo iOS app and Watch companion. See [apps/omiro/AGENTS.md](apps/omiro/AGENTS.md).
- `apps/web`: React Router web app. Finance and Career are sub-apps (`app/modules/<domain>`,
  `/finance/*`, `/career/*`); the contract is in `apps/web/app/domains.tsx`.
- `apps/cli`: the `hominem` command line, compiled as a standalone Bun binary.
- `services/api`: Hono HTTP server and BullMQ workers. See
  [services/api/AGENTS.md](services/api/AGENTS.md).
- `services/evals`, `services/proactivity`: eval runner and proactive evaluation engine.
- `packages/db`: Postgres, Kysely, Goose migrations (`hominem-database` skill).
- `packages/auth` (`@ponti-studios/auth`): session verification and identity types for apps outside
  this workspace that trust Hominem's Better Auth deployment.
- `packages/rpc`, `chat`, `env`, `ai`, `storage`, `queues`, `telemetry`, `utils` and the rest are
  shared libraries. `packages/hominem-auth` and `waveform-react-native` are Swift/native packages
  Omiro uses; the Watch logic is a local Swift package in `apps/omiro/watch/OmiroWatchCore`.
- `justfile` and `just/*.just`: the public command interface (`just --list` lists modules).
- `.agents/skills`: runbooks. A runbook with a companion decision doc names it in its own
  `SKILL.md`.

`@ponti-studios/ui` is the published Ponti Studios UI package (GitHub Packages, scope in `.npmrc`,
token in `~/.npmrc`). Don't copy its source into this repo. To move a component into it, follow
`.agents/skills/hominem-development/references/component-extraction.md`.

## Commands

Use `just` for its domain modules (`analysis`, `billing`, `db`, `deploy`, `diagnostics`, `evals`,
`mcp`, `mobile`, `ui`, plus `just otp <email>` for a manual dev login). Use `pnpm` for dev, lint,
format, typecheck, build, test and the pre-push gate; package scripts are internal Turbo primitives,
so prefer the `justfile` recipes.

```bash
pnpm run check
pnpm format && pnpm format:check
pnpm test --filter=@hominem/api...  # the trailing ... includes dependents
pnpm --filter @hominem/api dev
just db migrate && just db codegen
just db backup
```

Omiro verbs: `just mobile setup | doctor | sim | run | rebuild | check | e2e | maestro`. Shared
studio conventions are in the `studio-dev` skill. It and `ship-ios` are installed globally from
`ponti-studios/kernel`, not copied into this repo; `just studio-check` confirms they are there.

For unattended Omiro simulator runs (agent verification), use `scripts/run-omiro.sh`
(`env | boot | build | metro | launch | screenshot [path] | status | all`). It prepares
`.env.development.local`, boots the simulator, builds/launches the `OmiroDev` dev client with a
`simctl` install fallback, and manages Metro in the background. The `run-omiro` skill has
prerequisites and troubleshooting.

## Code style

- **oxlint** with `--deny-warnings` in every package: a warning fails `lint` like an error. Fix it,
  never suppress it. `typescript/no-explicit-any` is an error.
- **oxfmt**: single quotes, imports sorted ascending and case-insensitively. Run `pnpm format`
  before an edit is done.
- If a function only calls another function, write `() => name(args)` and skip the braces.
- **Never hand-write an RPC output type and cast `response.json()` to it.** Derive it with
  `InferResponseType` / `InferRequestType` from `hono/client` against `HonoClient`
  (`packages/rpc/src/core/api-client.ts`), like `packages/rpc/src/types/chat.types.ts` and
  `tasks.types.ts`.
- **After adding or changing a `services/api` route or schema, run `pnpm --filter @hominem/api
  build` before touching `apps/web` or `packages/rpc`.** `HonoClient` and `AppType` resolve against
  the committed `services/api/build/rpc/app.d.ts`, not live source.

## Architecture rules

- Web is the platform surface. Tasks, Collections, Finance and Career are sub-apps inside
  `apps/web`, not separate deployments. A sub-app renders and calls the API; it never imports
  `@hominem/db`, `@hominem/queues`, `@hominem/storage` or a `*-services` package. Omiro reaches data
  only through `@hominem/rpc`.
- The API owns identity. Global auth middleware resolves it before routing; protected routes reject
  requests without it. `/api/auth` routes are the exception and call Better Auth directly.
- The API exports `@hominem/api/types`, `@hominem/api/career` and `@hominem/api/finance` as type
  contracts. Clients consume them with no runtime dependency on the API.
- Only server-owned code imports `@hominem/db`. Generate types with `just db codegen`, never by
  hand. Validate all external input at runtime, and parse API responses before changing client
  state.
- Collections are neutral containers for any supported entity type, with no domain-specific kind.
  Tasks and scheduling intent live in Omiro's database. Calendar events are device-only EventKit
  data and are never mirrored to the server.
- Career: engagements are work history (employment, contract, freelance, volunteer, other).
  Portfolio projects are separate records linked through `career_project_engagements`. A company
  the user wants to work for is an application with status `WISHLIST`, not an engagement.

## Testing

- Use the lowest test level that observes the behavior and controls its dependency. Levels: unit
  for pure logic/parsers; component or hook tests with MSW for loading, latency, empty, error and
  retry states; API integration for routes, services, persistence, authorization and provider
  adapters; Playwright/Maestro for navigation, auth wiring, hydration, device APIs, layout,
  accessibility, real streaming and a few critical journeys.
- Mock at the nearest boundary that controls the behavior. Client tests use MSW; never add
  `TEST_MODE`, fake server modes or API-only mock handlers for client E2E. Clients must be testable
  alone with no Hono API, database or worker.
- Real E2E uses real Postgres, Redis, workers and transport processes. Only costly, side-effecting
  or nondeterministic vendors (LLM, payments, maps) may be mocked at their outbound network
  boundary, never with test branches in app code. Keep true E2E tests few; forced errors, delays,
  malformed payloads and races belong in MSW or API integration tests.
- All tests use the test database. Automated tests never call live production endpoints; vendor
  contract checks run separately against staging.
- **Authenticated tests** use `test@hominem.localhost` and the `hominem-auth-e2e` helpers. Never use
  a personal account or send this identity/OTP to production. Multi-user tests may create synthetic
  accounts with the stable one as main actor; mocked-auth unit tests may use fixture identities.

## Git and PRs

- Branches: `feature/<name>`. One pull request per body of work; PRs are squash-merged.
- Every commit follows Conventional Commits. Load the globally installed
  `engineering-workflows/references/kernel-git-commit/WORKFLOW.md` before staging, committing or
  pushing, and follow it exactly.
- PR titles are a plain sentence of five words or fewer; no `fix(scope):` prefix. Use
  [.github/pull_request_template.md](.github/pull_request_template.md).
- Give squash commits their own Conventional Commit subject when merging:
  `gh pr merge <number> --squash --subject "fix(finance): <summary> (#<number>)"`.
- CI: `main` requires `required-checks`, which waits for every other workflow the push started and
  fails if any failed. After re-running a failed workflow, re-run `required-checks` too.

## Documentation

- Docs live with the code: TSDoc, header comments on the owning file, MCP tool descriptions and
  tests. Don't add a top-level `docs/` directory, and don't add READMEs beyond setup.
- Write current rules and invariants, not incident stories or task lists. Git keeps the history.
- When a rule changes, update the comment or test that states it in the same change.

## Adding a package, app or service

- Type-only imports don't get a `workspace:*` dependency; use a `paths` alias to the emitted
  declaration instead (see `tsconfig.base.json`). Keep `services/api` and `packages/rpc` out of the
  composite reference graph with zero `references`.
- Follow the full checklist in
  [adding-package-or-service.md](.agents/skills/hominem-development/references/adding-package-or-service.md)
  for tsconfig, references, Dockerfile, validation workflow and deploy workflow rules.

## Build notes

- Types resolve through declarations, not source; `tsconfig.base.json` documents the rules.
  `turbo.json`'s `typecheck` depends on `^build`, so composite dependencies are built first.
- `assumeChangesOnlyAffectDirectDependencies` is editor-only. Projects not extending the shared
  `tsconfig.profiles/*` chain (Omiro extends Expo's) set it themselves.
