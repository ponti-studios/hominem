# Monorepo Boundaries Audit

**Date:** 28 Dec 2026
**Scope:** Workspace/package boundaries, dependency direction, type/runtime contracts, transport ownership, and code-reduction opportunities across `apps/*`, `packages/*`, and `services/*`.
**Mode:** Read-only audit. No application code changed.
**Method:** Inspected workspace manifests, pnpm/Turbo config, package exports, tsconfig paths, source import graphs, production-vs-test line counts, adapter import patterns, and direct-fetch call sites.

---

## 1. Executive Summary

- The core shape is sound: `apps/web` and `apps/omiro` are isolated apps, `packages/rpc` derives contracts from the API, `packages/env` has clean fragments, and `packages/chat` has real multi-consumer reuse.
- The biggest problems are **boundary drift**, not missing abstraction:
  - `services/api` exports source files instead of emitted declarations.
  - `packages/rpc` declares `@hominem/api` as a runtime workspace dependency even though all its API imports are `import type`.
  - `apps/web` and `apps/omiro` import `@hominem/storage`, contradicting their own written contract.
  - `packages/chat/src/client.ts` imports `@hominem/utils` at runtime, but `@hominem/utils` is only a devDependency.
- `packages/services` is a 371-prod-line generic package with one consumer (`services/api`) and duplicates Redis setup with `packages/queues`. It should be dissolved.
- `packages/cli` is a 9.5k-line executable misclassified as a library package. Move it to `apps/cli`; `packages/youtube-music` exists only for it.
- `services/api` RPC adapters still touch the database directly in 17 production files, weakening the application-service layer.
- **Recommended first move:** a small boundary-hygiene PR (API exports, RPC dependency cleanup, dead schema deletion, upload-policy relocation, chat dependency fix) before any structural moves.

---

## 2. Current Architecture Assessment

The repo currently has three app/service layers and a large shared package set:

- `apps/omiro` — 646 TS/TSX files, ~60k lines incl. tests; Expo iOS app.
- `apps/web` — 381 files, ~42k lines; React Router web app with Finance/Career/Tasks/Collections sub-apps.
- `services/api` — 669 files, ~114k lines incl. tests; Hono HTTP, RPC, MCP, workers, auth, billing.
- `services/proactivity`, `services/evals` — focused side services.
- 20 workspace packages under `packages/*`.

### What works well

- Typed Hono RPC is real: `packages/rpc/src/core/api-client.ts` uses `HonoClient`, and `packages/rpc/src/types/*.types.ts` derive outputs with `InferResponseType` / `InferRequestType` rather than hand-written response types.
- Tasks are a good adapter pattern: `services/api/src/mcp/tools/tasks.ts` and `services/api/src/rpc/routes/tasks.ts` both call `application/task.service` and share `schemas/tasks.schema`.
- `packages/chat` has explicit subpath exports (`./types`, `./client`, `./server`, `./schemas`, `./projection`), not one giant barrel.
- `@ponti-studios/auth` is genuinely shared by web, API, and Omiro; `packages/hominem-auth` is a separate Swift package for native auth.

### Where it is overcomplicated or leaking

- `services/api/package.json:7-15` points `exports` `types` conditions at `./src/rpc/app.ts` and `./src/rpc/routes/finance.ts`, while the entire repo contract (see `tsconfig.base.json` header and `apps/web/tsconfig.json` comments) says type contracts resolve through `services/api/build/rpc/*.d.ts`. Today consumers only work because every app/package duplicates `paths` overrides.
- Three Redis layers exist: `packages/queues/src/redis.ts`, `packages/services/src/redis.ts`, and `services/api/src/redis.ts`. The API imports both `@hominem/queues` and `@hominem/services/redis` across workers and routes.
- `apps/web/app/domains.tsx:3-5` says sub-apps never import `@hominem/storage`, yet `apps/web/package.json:31` and `apps/omiro/package.json:42` depend on it for upload constants.
- `packages/cli` has 93 non-test source files and ~9.5k prod lines, a `bin`, and no consumers in the workspace — that's an app, not a shared package.

### Production vs test line counts (selected)

| Area                           | Production lines | Test lines |
| ------------------------------ | ---------------: | ---------: |
| `packages/finance/src`         |            9,969 |      4,590 |
| `packages/career/src`          |              427 |        238 |
| `services/api/src/application` |           23,586 |      9,541 |
| `services/api/src/rpc`         |            5,525 |      7,186 |
| `services/api/src/mcp`         |            8,955 |     20,216 |
| `services/api/src/routes`      |            5,809 |      1,955 |
| `packages/cli/src`             |            9,491 |      3,043 |
| `packages/youtube-music/src`   |            8,001 |      1,276 |
| `packages/services/src`        |              371 |         40 |

---

## 3. Package-By-Package Assessment

| Workspace                        | Role                                          | Verdict                      | Reasoning / risk                                                                                                                                                 |
| -------------------------------- | --------------------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`                       | React Router platform + sub-apps              | **Keep**                     | Clear sub-app contract, but remove `@hominem/storage` dependency and stop bypassing RPC with ad-hoc fetches in Career/chat edges.                                |
| `apps/omiro`                     | Expo iOS app                                  | **Keep**                     | Good app boundary; `@hominem/storage` constants leak; imports safe subpaths of `@hominem/ai` but that package mixes server dependencies.                         |
| `services/api`                   | Main API, RPC, MCP, workers                   | **Keep, simplify internals** | Correct owner of server logic. Fix package exports; move direct DB access out of RPC adapters incrementally.                                                     |
| `services/proactivity`           | Proactive engine                              | **Keep**                     | Focused consumer of `@hominem/ai`, used only by API, coherent domain.                                                                                            |
| `services/evals`                 | Eval runner                                   | **Keep**                     | Standalone tooling; not really a deployed service. Consider `tools/evals` later, low priority.                                                                   |
| `packages/rpc`                   | Typed client, RPC types, query keys           | **Keep, trim deps**          | Good contract layer. Remove `@hominem/api` workspace dep (type-only via paths), delete dead `tasks.schemas.ts`, then drop unused `zod`.                          |
| `packages/chat`                  | Chat types, schemas, client/server/projection | **Keep**                     | Strong multi-consumer package. Move `@hominem/utils` from devDependencies to dependencies (or stop importing it in `client.ts`).                                 |
| `packages/db`                    | Kysely/Postgres repositories                  | **Keep, server-only**        | Correct ownership. Tighten wildcard exports (`./services/*`, `./types/*`, `./test/*`) to named subpaths if practical.                                            |
| `packages/ai`                    | Model client + reply config                   | **Split later**              | Real reuse across API/Omiro/Career/Proactivity, but it mixes server-only deps (`@hominem/db`, `@hominem/telemetry`) with mobile-safe reply profile/model config. |
| `packages/services`              | `files`, `email`, `redis` helpers             | **Dissolve**                 | Generic name, 371 prod lines, single consumer (`services/api`), duplicate Redis client.                                                                          |
| `packages/queues`                | BullMQ queues + Redis                         | **Keep; make Redis owner**   | Already exports `redis`. Add `@hominem/env` and use one validated connection factory.                                                                            |
| `packages/storage`               | R2/S3 storage + upload policy                 | **Keep; move policy out**    | Server S3 code belongs here; pure `upload-policy.ts` is client-safe and should not force `@hominem/storage` into web/Omiro deps.                                 |
| `packages/finance-services`      | Finance domain logic + integration tests      | **Keep**                     | ~10k prod lines with deep tests; API-only consumer is reasonable domain separation. Tighten `"./*"` exports.                                                     |
| `packages/career-services`       | Career/resume domain logic                    | **Keep for now**             | Only 427 prod lines and API-only; tighten exports. Candidate to merge into API if it stays small.                                                                |
| `packages/env`                   | Typed env fragments                           | **Keep**                     | Small, real shared boundary.                                                                                                                                     |
| `packages/utils`                 | Pure helpers                                  | **Keep**                     | Genuine cross-cutting reuse; good home for upload policy constants after relocation.                                                                             |
| `packages/telemetry`             | OTel setup                                    | **Keep**                     | Used across server packages.                                                                                                                                     |
| `packages/auth`                  | Public `@ponti-studios/auth`                  | **Keep**                     | Shared by all three apps; external publishing is intentional.                                                                                                    |
| `packages/waveform-react-native` | Omiro native waveform module                  | **Keep**                     | Single-app native module; package isolation is justified.                                                                                                        |
| `packages/hominem-auth`          | Swift native auth package                     | **Keep**                     | Not a pnpm workspace package; don't confuse with `@ponti-studios/auth`.                                                                                          |
| `packages/cli`                   | `hominem` executable                          | **Relocate to `apps/cli`**   | It is an app with a `bin`, 93 prod source files. No workspace consumers.                                                                                         |
| `packages/youtube-music`         | Vendored YouTube Music connector              | **Keep as package for now**  | Only consumed by CLI (`packages/cli/src/commands/ytm.ts:1`); keep if vendored isolation is useful, otherwise co-locate with CLI.                                 |

---

## 4. Duplication And Over-Engineering Map

- **API contract duplication:** `services/api/package.json:9-14` points type exports at source while `packages/rpc/tsconfig.json` and app tsconfigs point at `services/api/build/rpc/*.d.ts`. One source of truth is missing; new consumers break silently.
- **Type-only dependency declared as runtime:** `packages/rpc/package.json:48` has `"@hominem/api": "workspace:*"`, but `packages/rpc/src/core/api-client.ts:1` and `finance.ts:1` are `import type`. Comments in `packages/rpc/tsconfig.json`, `apps/web/tsconfig.json`, and `apps/omiro/tsconfig.json` explicitly say it isn't a real dependency.
- **Duplicate task schema:** `TaskRecordSchema` is defined identically in `packages/rpc/src/types/tasks.schemas.ts` and `services/api/src/schemas/tasks.schema.ts`. The RPC copy has zero repository consumers outside its own barrel export (`packages/rpc/src/types/index.ts:12`). It is also the only reason `zod` is a dependency of `@hominem/rpc`.
- **Undeclared runtime dependency:** `packages/chat/src/client.ts:429` imports `isObject` from `@hominem/utils` at runtime, but `packages/chat/package.json` lists `@hominem/utils` only under `devDependencies`.
- **Storage policy leaking across app boundary:** `apps/web/app/lib/chat-attachments.ts:11`, `apps/web/app/components/chat/chat-attachments.tsx:9`, `apps/omiro/services/files/use-file-upload.ts:6`, and `apps/omiro/components/composer/ComposerContext.tsx:3` import `@hominem/storage/constants`, which maps to `packages/storage/src/upload-policy.ts` — pure constants/validation buried in a server storage package.
- **Redis duplication:** `packages/queues/src/redis.ts` creates an ioredis client from raw `process.env.REDIS_URL` and throws if missing; `packages/services/src/redis.ts` creates another via validated `env.REDIS_URL`; `services/api/src/redis.ts` dynamically re-exports the second. API workers and routes use both queues and `services/redis` in the same runtime.
- **Adapter DB leakage:** 17 production RPC route files import `@hominem/db` directly (not just `db/errors` or types), e.g. `rpc/routes/chats.ts`, `chats.$chatId.ts`, `files.ts`, `health.ts`, `health.kitchen.ts`, `inbox.ts`, `memory.ts`, `finance.accounts.ts`, `finance.categories.ts`, `finance.tags.ts`. Only `mcp/tools/memory.ts` does so in MCP (plus a type-only import in `mcp/tools/notes.ts`). The Tasks route/tool pattern is the model to copy.
- **Web bypassing RPC:** Career uploads/SSE use `careerApiUrl()` + raw `fetch`/`EventSource` across `apps/web/app/modules/career/lib/server-client.ts`, `resume-import-api.ts`, `UploadResumeForm.tsx`, `ApplicationResumeTab.tsx`, `SlugEditor.tsx`, `ResumeImportSection.tsx`; chat attachments use direct upload-intent fetches in `apps/web/app/lib/chat-attachments.ts`. The temporary `/chat` assistant-ui spike is explicitly marked temporary in `apps/web/app/domains.tsx`, so it is out of scope.
- **Partial query-key ownership:** `packages/rpc/src/core/query-keys.ts` owns inbox/notes/chats/files/tasks/usage keys, but web hooks still invent local keys (`apps/web/app/hooks/use-tasks.ts:5`, `use-collections.ts:5`, finance hooks), and Omiro wraps some keys locally with extras. Cache invalidation drift is possible.

---

## 5. Code Reduction Map

### Quick wins

- Fix `services/api/package.json` `exports` types to point at `build/rpc/app.d.ts` and `build/rpc/routes/finance.d.ts`.
- Remove `@hominem/api` from `packages/rpc/package.json`.
- Delete `packages/rpc/src/types/tasks.schemas.ts`, remove the export in `types/index.ts`, and drop `@hominem/rpc`'s `zod` dependency after verifying no external consumer.
- Move `@hominem/utils` to runtime dependencies in `packages/chat/package.json` (or replace the tiny `isObject` use).
- Move the pure upload policy (`packages/storage/src/upload-policy.ts`) to `@hominem/utils/files` (or similar), update the four client imports, and remove `@hominem/storage` from `apps/web` and `apps/omiro` package.json.

### Medium refactors

- Dissolve `packages/services`: move email + file processing into `services/api` (its only consumer), and merge Redis usage into `@hominem/queues` so one validated client exists. This deletes the workspace package, removes many duplicate imports, and eliminates the second connection pool.
- Move `packages/cli` → `apps/cli`; decide whether `packages/youtube-music` stays a package or nests under the CLI app.
- Tighten wildcard exports on `packages/finance`, `packages/career`, `packages/db`.
- Centralize Career multipart/SSE and chat attachment upload transport in `@hominem/rpc` or one typed helper, instead of scattered `fetch`/`EventSource`.

### Deeper changes

- Move direct DB queries in the 17 RPC route files into `services/api/src/application` services; adapters stay thin.
- Split mobile-safe reply config out of `@hominem/ai` (or enforce subpath boundary tests) so Omiro never risks pulling `@hominem/db`/`@hominem/telemetry`.
- Consolidate query keys into one exported factory consumed by both web and Omiro.

---

## 6. Target Architecture Proposal

```
apps/
  web/          React Router web app + sub-apps
  omiro/        Expo iOS app
  cli/          moved from packages/cli

services/
  api/          HTTP/RPC/MCP adapters, workers, application services
  proactivity/  proactive engine
  evals/        eval harness

packages/ (client-safe)
  rpc/          Hono client, inferred types, query keys, transport
  chat/         shared chat domain/types/client/server/projection
  auth/         @ponti-studios/auth
  env/          env fragments
  utils/        pure helpers including upload policy

packages/ (server-only)
  db/           Postgres/Kysely repositories
  ai/           server model client + (optionally split) pure reply config
  finance-services/
  career-services/
  storage/      R2/S3 storage only
  queues/       BullMQ + single Redis client
  telemetry/
```

### Boundary rules

- Apps depend on `@hominem/rpc`, `@hominem/chat`, `@hominem/env`, `@hominem/utils`, `@ponti-studios/auth`, `@ponti-studios/ui`. They never import `@hominem/db`, `@hominem/storage`, `@hominem/queues`, or `*-services`.
- `@hominem/rpc` imports API types only via `services/api/build/rpc/*.d.ts` paths; no runtime workspace dependency on `@hominem/api`.
- HTTP, RPC, and MCP adapters in `services/api` all call application services; only domain/server layers touch `packages/db`.
- `@hominem/queues` owns the single Redis client (using `@hominem/env/redis`), and all workers/rate limiters import it.
- Schemas live once, in the owning domain/API package, and are re-exported when shared. No duplicate schema in `packages/rpc`.

---

## 7. Prioritized Refactor Plan

### Phase 1 — quick boundary hygiene (one small PR)

1. Fix API `exports` types paths to emitted declarations.
2. Remove `@hominem/api` workspace dep from `packages/rpc`.
3. Delete dead `packages/rpc/src/types/tasks.schemas.ts` + `zod` dep.
4. Fix `@hominem/chat` runtime `@hominem/utils` dependency.
5. Move upload policy to `@hominem/utils` and remove `@hominem/storage` from web/Omiro.

### Phase 2 — structural simplification

1. Dissolve `packages/services`; consolidate Redis in `packages/queues`; move email/file processing into API.
2. Move `packages/cli` → `apps/cli`; decide YouTube Music package location.
3. Tighten wildcard exports on finance/career/db.
4. Add a CI import-boundary check (or extend knip) that fails if apps import server packages or packages use undeclared workspace deps.

### Phase 3 — deeper architecture

1. Migrate direct DB access out of RPC routes, domain by domain (`files`, `health`, `inbox`, `chats`, `memory`, finance tags/accounts/categories).
2. Move Career upload/SSE and chat attachment transport behind typed RPC helpers.
3. Split mobile-safe reply config out of `@hominem/ai` if Omiro continues consuming it.
4. Unify query-key ownership across web and Omiro.

---

## 8. Risk And Regression Analysis

- **API exports change:** low code risk, high contract payoff. Must verify fresh-clone build order: `pnpm --filter @hominem/api build` before RPC/web/Omiro typecheck; run `pnpm run check` plus format/lint/typecheck/tests for affected packages. Watch `services/api/tsconfig.emit.json` paths.
- **Removing `@hominem/api` from `@hominem/rpc`:** ensure Turbo still builds API before RPC's declaration emit (`turbo.json` already has `@hominem/rpc#build` depends on `@hominem/api#build`; verify test/typecheck order in a fresh clone). Add/adjust explicit task deps if needed.
- **Deleting `tasks.schemas.ts`:** grep shows no repo consumer; risk is external/private package consumers, so check package publishing/private expectations before deleting. Keep a compatibility re-export from the API schema if needed.
- **Dissolving `packages/services` / Redis:** moderate risk because connection behavior differs (`process.env` throw vs validated default URL, `maxRetriesPerRequest: null`). Preserve options in one factory, test workers, rate limiter, MCP tokens, messaging, and boot with missing/invalid `REDIS_URL`. Avoid running a second connection in the same process.
- **Moving upload policy:** low risk; upload behavior tests in `packages/storage` and web/omiro component tests should stay green. No runtime storage SDK should enter client bundles.
- **RPC route DB cleanup:** highest behavior risk. Do one domain per PR, preserve HTTP status/error shapes and auth checks, rely on existing route/integration tests (`services/api/src/rpc/routes/*.test.ts`). Don't big-bang it.
- **CLI relocation:** low runtime risk, moderate script/CI risk; update `tsconfig.json` reference, root scripts, `justfile`/docs, and verify `pnpm --filter @hominem/cli build` still emits `bin/hominem`.
- **Test gaps:** no automated check currently catches package.json-vs-imports drift (these leaks are exactly what a boundary check would have caught). Add that alongside Phase 1/2.
- Unrelated dirty files in the working tree were left untouched during this read-only audit.

---

## 9. Final Recommendation

Do **Phase 1 now** as a single behavior-preserving cleanup PR — it removes real contract drift without touching product behavior. Then dissolve `@hominem/services` and move the CLI to `apps/cli`. Treat the RPC-route-to-application-service migration as a separate, domain-by-domain follow-up so changes stay reviewable and test-backed.
