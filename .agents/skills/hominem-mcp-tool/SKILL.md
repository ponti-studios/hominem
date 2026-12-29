---
name: hominem-mcp-tool
description: 'Add or extend MCP tools in the hominem API: registerTool in services/api/src/mcp/tools/<domain>.ts, scope wiring in scopes.ts and application/capability.ts, import gating in mcp/register-tools.ts, and a tools/<domain>-crud.test.ts integration test. Use when adding/reviewing an MCP-callable capability (resultCap, requiresConfirmation, preview, guidance).'
---

# Add an MCP tool to hominem

Covers the **MCP surface only** — `registerTool` wiring, scopes, and MCP tool
tests. If the resource also needs REST (`rpc/routes`) or a web UI, use
`hominem-resource`; its "thin adapter over one shared service" rule still
applies even when MCP is the only surface.

Adding a tool to an existing domain: skip step 1 (capability, scopes, import
gate already exist). A new domain: do all steps in order.

## Where files live

| Layer                 | Path                                               | Owns                                                |
| --------------------- | -------------------------------------------------- | --------------------------------------------------- |
| Capability + scopes   | `services/api/src/application/capability.ts`       | `CAPABILITIES`, `CapabilityDefinition`              |
| Scope registry        | `services/api/src/scopes.ts`                       | `MCP_SCOPES`, `MCP_ENABLED_SCOPES`                  |
| Tool registration     | `services/api/src/mcp/register-tools.ts`           | Conditional `import('./tools/<domain>')`            |
| Tool registry/runtime | `services/api/src/mcp/tool-registry.ts`            | `registerTool`, `callTool`, `resultCap` enforcement |
| Schemas               | `services/api/src/schemas/<domain>.schema.ts`      | Zod input/output shapes                             |
| Service               | `services/api/src/application/<domain>.service.ts` | Query/business logic, owner-scoped                  |
| Tool wiring           | `services/api/src/mcp/tools/<domain>.ts`           | `registerTool` calls only, no business logic        |
| Chat routing fallback | `services/api/src/mcp/chat-tool-adapter.ts`        | `inferMuseCapabilities` keywords (optional)         |
| Tests                 | `services/api/src/mcp/tools/<domain>-crud.test.ts` | Registration + CRUD + cross-user isolation          |

## Steps

### 1. New domain: capability, scopes, import gate

- Add the domain alphabetically to `CAPABILITIES` in
  `application/capability.ts`. `Capability` and
  `Scope = \`${Capability}:${ScopeAction}\`` derive from it, so a typo'd scope
  string fails typecheck instead of silently dropping at runtime.
- Add `<domain>:read` and/or `<domain>:write` alphabetically to `MCP_SCOPES` in
  `scopes.ts`; only add `:write` if at least one tool mutates.
  `MCP_ENABLED_SCOPES` defaults to all of `MCP_SCOPES`; leave it unless
  deliberately trimming registration.
- In `mcp/register-tools.ts`, gate the tool file import like the existing pair:

```ts
if (isEnabled('task:read', 'task:write')) imports.push(import('./tools/tasks'));
```

`isEnabled` is `some`, not `every`: the file loads if _either_ scope is enabled;
each tool's own `scopes` array is enforced per call.

### 2. Schemas

In `schemas/<domain>.schema.ts`: one output schema per resource shape, one input
schema per operation. Reuse helpers/idioms from sibling files
(`career.schema.ts`, `tasks.schema.ts`). Two real bug sources:

- **`outputSchema` must match the service return shape exactly.** `callTool`
  re-parses the result against it and throws on mismatch. Use `.nullable()`
  where the service can return `null`.
- **Partial-update schemas need a non-empty refine**:
  `.partial().refine((data) => Object.keys(data).length > 0, ...)` — without it
  `{}` reaches the DB as an empty-`SET` no-op. See `careerProfileUpdateSchema` /
  `UpdateTaskSchema`.

### 3. Service: nullable/boolean not-found convention

MCP tools never throw for expected "not found". Wrap `NotFoundError` (from
`@hominem/db/errors`) in the application service:

```ts
try {
  return await TaskRepository.update(db, id, ownerUserId, patch);
} catch (error) {
  if (error instanceof NotFoundError) return null;
  throw error;
}
```

`NotFoundError` sets its prototype correctly, so `instanceof` is safe. This lets
`preview` and writes treat absence as ordinary data (`{ task: null }` /
`{ removed: false }`) instead of an MCP error. If the same service backs an RPC
route, that route maps `null`/`false` back to `NotFoundError` (404). A
_create_-time reference check (e.g. invalid `parentTaskId`) is a genuine client
error — leave it throwing.

Every query must be scoped by `ownerUserId`/`ownerUserid`: `app.*` tables are
RLS-forced, but the service role bypasses RLS.

DB gotchas for new list/detail services:

- **Kysely `CamelCasePlugin` + `.as('snake_case')`**: compiles fine but the JS
  result key is camelCased anyway. Always alias the camelCase form
  (`.as('childCount')`) so type and runtime key agree.
- **`resultCap` needs a query bound**: a tool declaring `resultCap: 100` backed
  by an unbounded query hard-fails once data exceeds 100. Add matching
  `.limit(...)` to the query.

### 4. Register the tool(s)

In `mcp/tools/<domain>.ts`, use `registerTool` per operation; mirror `career.ts`.

- Share a `writeTool` object (spread `...writeTool`) for fields repeated by
  writes; use `const noInputSchema = z.object({})` for parameterless reads.
- `readOnly: true` for reads; writes list a `:write` scope.
- Set `destructive`/`idempotent` explicitly on every write — the server fallback
  treats unannotated writes as destructive and non-idempotent. Deletes/removes →
  `destructive: true`; creates, field updates, complete/reopen, save/replace →
  `destructive: false`. Repeatable no-op-on-repeat operations (delete,
  update-to-value, complete/reopen) → `idempotent: true`; pure append/create →
  `idempotent: false`.
- Destructive tools need `requiresConfirmation: true` and a `preview`. `preview`
  re-validates the input itself (`schema.safeParse`), returns a small
  human-readable summary or `null`, and never throws. Omitting `preview` does
  not skip confirmation (`server.ts`'s `createToolHandler` falls back to generic
  "Confirm: `<title>`?"); only a `preview` explicitly returning `null` skips the
  prompt. Add meaningful context (entity name, not just id).
- Put `guidance.dependencies` on id-taking tools pointing at the list/detail tool
  that produces the id.
- Cross-domain tools list **every** relevant scope; `listToolsForScopes`
  requires the caller to hold all of them.
- `resultCap` must be ≥ the largest array any output field can hold.

### 5. Optional: Muse keyword fallback

If the domain should be reachable from Muse chat (which can't reliably emit a
structured tool-router response), add a short keyword list to `terms` in
`inferMuseCapabilities` (`mcp/chat-tool-adapter.ts`):

```ts
['task', ['task', 'to-do', 'todo', 'checklist', 'reminder']],
```

Only for domains meant to be chat-reachable by casual phrasing; it is a
fallback, not required for every tool.

### 6. Tests

Create `mcp/tools/<domain>-crud.test.ts` (or `<domain>.test.ts`) mirroring
`tasks-crud.test.ts` / `career-crud.test.ts`: insert fixed `userId`/`otherUserId`
rows with `pool.query(... ON CONFLICT (id) DO NOTHING)`, import the tool file for
its registration side effect, and call `callTool`. Cover, per tool:

- Happy path (create → list → detail round-trip).
- **Cross-user isolation** for every id-scoped read/write/delete — call as
  `otherUserId` and assert the nullable/boolean not-found result
  (`{ task: null }`, `{ removed: false }`), never an error. This is the most
  important test: a missing owner filter is a cross-tenant leak.
- Schema rejection edge cases (empty update, invalid state transition).
- Any filter, bound, or promise in the tool description (`resultCap`/`limit`).

Clean up rows you create (`db.deleteFrom(...)`) — this runs against the real
test database, not mocks.

### 7. Validate

If you touched `packages/db/src/*`, rebuild it first — `services/api` resolves
`@hominem/db/*` types from `packages/db/build/*.d.ts`:

```bash
cd packages/db && pnpm exec tsrs -p tsconfig.json
```

Then from `services/api`:

```bash
pnpm exec vitest run src/mcp/tools/<domain>-crud.test.ts
pnpm exec vitest run src/mcp
pnpm typecheck
pnpm exec oxfmt <changed files> --write
```

Finish with the full gate (`pnpm run check` and `pnpm format:check`; see
`hominem-workflow`).

## Review invariants

- `mcp/tools/<domain>.ts` has only `registerTool` wiring; business logic lives
  in `application/<domain>.service.ts` (shared with RPC if present).
- Every service query scopes by the caller's owner ID; expected not-found is
  nullable/boolean, never thrown from a tool or preview call.
- `resultCap` is backed by a real `.limit(...)`; destructive tools declare
  `requiresConfirmation` + `preview`; new scopes are in `scopes.ts` and gated in
  `register-tools.ts`; new capabilities are alphabetical in `CAPABILITIES`.
- Every id-scoped tool has a cross-user-isolation test.

Cross-cutting: full resource pattern `hominem-resource`; migrations/type regen
`hominem-database`; completion gate `hominem-workflow`.
