---
name: hominem-resource
description: 'Add a new resource (domain) to the hominem API: shared Zod schemas, one application service, thin MCP tools and Hono RPC routes over it, optional typed client layer in packages/rpc/src/types + web/omiro hooks, and integration tests. Use when adding a feature reachable over MCP, HTTP/RPC, and/or web UI, or reviewing the shared-implementation pattern.'
---

# Add an API resource to hominem

A resource (e.g. `calendar`, `people`, `career`) has **one shared service layer**
exposed only through the surfaces it needs: MCP tools
(`services/api/src/mcp/tools/*.ts`), RPC routes (`services/api/src/rpc/routes/*.ts`),
and optional web/mobile client types + hooks. MCP-only or RPC-only is normal;
every existing surface is a thin adapter over the same schemas
(`services/api/src/schemas/`) and query logic
(`services/api/src/application/*.service.ts`).

**Golden rule: MCP and RPC are thin adapters over ONE shared implementation.**
Both import the same Zod schemas and service functions; never fork query logic or
schemas between them. A behavior change is one application-layer edit verified
by one test suite.

```text
DB (packages/db) -> schemas <- application/*.service.ts -> mcp/tools AND rpc/routes
```

## Where files live

| Layer                  | Path                                                                                                                                                                                 | Owns                                        |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------- |
| Schema                 | `services/api/src/schemas/<domain>.schema.ts`                                                                                                                                        | Zod input/output contract                   |
| Service                | `services/api/src/application/<domain>.service.ts`                                                                                                                                   | Query/business logic, owner-scoped          |
| MCP tool               | `services/api/src/mcp/tools/<domain>.ts`                                                                                                                                             | `registerTool` wiring only                  |
| RPC routes             | `services/api/src/rpc/routes/<domain>.ts`                                                                                                                                            | Hono route wiring only                      |
| RPC types (optional)   | `packages/rpc/src/types/<domain>.types.ts`                                                                                                                                           | `InferResponseType`/`InferRequestType` only |
| Client hook (optional) | `apps/web/app/hooks/use-<domain>.ts` and/or `apps/omiro/hooks/use-<domain>.ts`                                                                                                       | query/mutation wiring only                  |
| Tests                  | `services/api/src/application/<domain>.service.test.ts`, `mcp/tools/<domain>.test.ts`, `rpc/routes/<domain>.test.ts`, optional schema test and `apps/web/tests/e2e/<domain>.spec.ts` | Behavior verification                       |

## Workflow

1. **Schema first.** New tables/columns: run the Goose migration workflow
   (`hominem-database`): write migration, `just db migrate`, `just db codegen`
   (and `just db migrate test` for the test DB). Code uses camelCased snake_case
   columns from `packages/db/src/types/database.ts` (`owner_userid` →
   `ownerUserid`, `start_date` → `startDate`).

2. **Shared Zod schemas** in `schemas/<domain>.schema.ts`: one output per shape,
   one input per operation. Reuse helpers (`limitSchema`, `isoDateSchema`,
   `fromBeforeTo`) and patterns from `calendar.schema.ts` / `people.schema.ts`
   instead of inventing validation. MCP `outputSchema` must match the service
   return shape exactly (`callTool` re-parses and throws on mismatch); use
   `.nullable()` where the DB can return null.

3. **One service** in `application/<domain>.service.ts`:
   - Export functions like `getX({ ownerUserId, ...input })`. The caller is the
     first arg, available from MCP (`ownerUserId`) and RPC
     (`c.get('auth')!.userId`).
   - Use `db` from `@hominem/db` (Kysely + `CamelCasePlugin`); prefix tables with
     `app.` (`app.people`, `app.events`). `app.*` is RLS-forced, but the service
     role bypasses RLS — **scope every query by `ownerUserid`**.
   - Throw `ValidationError` and create-time reference errors. For expected
     not-found: an MCP-backed service returns `null`/`false` (see
     `hominem-mcp-tool`), and the RPC route turns that into `NotFoundError` (404).
     An RPC-only service may throw `NotFoundError`.
   - Keep list results bounded with `limit` so MCP `resultCap` never trips.
   - Timestamps are raw Postgres strings (e.g. `2026-07-10 09:00:00+00`), not ISO,
     because `packages/db/src/db.ts` registers string parsers. Design schemas/tests
     around that.

4. **MCP adapter** in `mcp/tools/<domain>.ts`: one `registerTool` per operation
   calling the service directly. Pass `name`, `title`, `description`,
   `inputSchema`, `outputSchema`, `readOnly`, `scopes`,
   `sensitivity` (`sensitive` for personal data, else `standard`), and
   `resultCap` ≥ every array field's max length. For a new domain wire:
   - `application/capability.ts` — add to `CAPABILITIES`.
   - `scopes.ts` — add `<domain>:read`/`:write` to `MCP_SCOPES`
     (`better-auth.ts` imports it for OAuth discovery).
   - `mcp/register-tools.ts` — gate the import with
     `if (isEnabled('<domain>:read', '<domain>:write')) imports.push(import('./tools/<domain>'));`.
   - Each tool's own `scopes` array — callers must hold **every** listed scope;
     cross-domain tools (e.g. `person_timeline`) list all of them.

   `hominem-mcp-tool` owns the details (not-found, confirmation, resultCap,
   tests).

5. **RPC adapter** in `rpc/routes/<domain>.ts`: Hono routes calling the same
   service. Flat response, no envelope. When the shared output schema is also the
   MCP contract, `return c.json(outputSchema.parse(result))`; otherwise return
   the repository DTO directly (`c.json(toNoteDto(note))`) or a small object
   (`{ removed }`, `{ success: true }`), as `tasks.ts`, `notes.ts`, and
   `collections.ts` do. **Never** use `parseDataEnvelope`/`{ data }` (legacy
   `personal.ts` only; copying it is a defect).

   Use `zValidator` for input, `authMiddleware`, and mount the router in
   `services/api/src/rpc/app.ts` (`import { calendarRoutes } from './routes/calendar'`
   then `.route('', calendarRoutes)`; prefixed routes use `.route('/prefix', ...)`).
   Handlers are one-liners delegating to the service — no query logic. `c.json()`
   defaults to 200; pass a status only when it genuinely differs (e.g. 201 create).

6. **Client layer** only if `apps/web` or `apps/omiro` consumes the resource:
   a. Rebuild the API first: `pnpm --filter @hominem/api build`.
   `packages/rpc`'s `HonoClient`/`AppType` resolve against
   `services/api/build/rpc/app.d.ts`, not live source; skipping gives a false
   "property doesn't exist on client" error in unchanged frontend code.
   b. Derive types in `packages/rpc/src/types/<domain>.types.ts` with
   `InferResponseType`/`InferRequestType` against `HonoClient` (pattern:
   `chat.types.ts`, `tasks.types.ts`):
   `type _FooEndpoint = HonoClient['api']['foo']['$get']; export type FooOutput = InferResponseType<_FooEndpoint, 200>; export type FooInput = InferRequestType<_FooEndpoint>['query']`.
   **Never** hand-write an output type and cast `response.json()` with
   `as Promise<FooOutput>`; duplicates drift silently.
   c. Hook in the app(s) that consume it:
   - web `apps/web/app/hooks/use-<domain>.ts` (mirror `use-tasks.ts`,
     `use-collections.ts`); Omiro `apps/omiro/hooks/use-<domain>.ts` or
     `apps/omiro/services/<domain>/` (mirror `useArchivedChats.ts`). Same
     `@hominem/rpc/react` client; don't add an unused web hook.
   - Use one base query key per resource plus derived keys per parameterized
     query (`use-collections.ts`'s `collectionsKey`/`collectionDetailKey(id)`);
     not one flat key for everything. Mutations call
     `queryClient.invalidateQueries({ queryKey })` in `onSuccess`, invalidating
     the detail key and base list when a single-resource mutation refreshes it.

7. **Tests** against the real `app-test` Postgres database:
   - Service (`application/<domain>.service.test.ts`): call functions directly;
     `beforeAll`/`afterAll` delete fixed test users with
     `pool.query('DELETE FROM "user" WHERE id = $1', [id])` (cascades owned
     `app.*` rows), insert users, exercise functions, assert return shape and for
     destructive operations query the table directly to confirm dependents are
     gone — don't trust `{ removed: true }` alone.
   - MCP (`mcp/tools/<domain>.test.ts`): mirror `people.test.ts`/`calendar.test.ts`;
     same setup, `await import('./<domain>')`, `callTool(userId, '<tool>', input)`,
     assert `structuredContent`, including raw timestamp strings.
   - RPC (`rpc/routes/<domain>.test.ts`): mirror `personal.test.ts`; build a Hono
     app with `requestIdMiddleware`, `apiErrorHandler`,
     `validationErrorMiddleware`, mount route, call `app.request(...)`, mocking
     `@hominem/db` or the service with `vi.hoisted`.
   - Schema test when validation logic is non-trivial.
   - Web e2e (`apps/web/tests/e2e/<domain>.spec.ts`) required for web UI flows
     spanning two users (invites, sharing, collaboration):
     1. Mint second account:
        `E2E_TEST_EMAIL=<email> E2E_EXPORT_PREFIX=E2E_COLLABORATOR pnpm --filter @hominem/api e2e:setup`.
     2. Drive with manual
        `browser.newContext({ storageState: collaboratorAuthPath })`, not default `page`.
     3. Assert destructive/permission-boundary actions via `page.request.*`, not
        clicking `window.confirm()` (click hangs this browser automation; a
        following `page.goto`/`reload` recovers, but the click times out).

8. **Validate** from `services/api`:

```bash
pnpm exec vitest run <path/to/test>
pnpm exec vitest run src/mcp
pnpm typecheck
pnpm lint
pnpm exec oxfmt <changed files> --write
```

Then run the full gate (`pnpm run check` and `pnpm format:check`; see
`hominem-workflow`).

## Review invariants

- The service layer is the single implementation; tool/route files contain only
  `registerTool`/Hono wiring. Duplicated query logic or per-surface schema
  redefinitions is a defect.
- MCP-only and RPC-only resources are normal; add a surface only when a client
  needs it. Whichever surfaces exist share the one service.
- Every query is scoped by `ownerUserid` (`app.*` is RLS-forced).
- Read-only tools use `readOnly: true`; writes declare write scopes and gate their
  import in `mcp/register-tools.ts`.
- `resultCap` ≥ largest returned array; list queries carry a `limit`.
- New MCP scopes are in `MCP_SCOPES` (`scopes.ts`), gated in
  `register-tools.ts`, and reflected in the `WWW-Authenticate` scope string
  asserted by `mcp/server.test.ts`.
- Responses go through the shared output schema (`callTool`/`outputSchema.parse`)
  rather than hand-assembled payloads.
- Client RPC types come from `InferResponseType`/`InferRequestType` against
  `HonoClient`, never a hand-written duplicate of the Zod schema.

Cross-cutting: Goose migrations + codegen (`hominem-database`); full gate
(`hominem-workflow`); legacy SQLite warehouse (`~/Developer/warehouse`) —
cross-check its schema when a new resource maps to tables that still exist
there.
