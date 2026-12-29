---
name: rpc-route-analyzer
description: Analyze Hominem RPC routes for crossed architectural seams, misplaced logic, and inconsistent route patterns; produce an evidence-backed ownership and extraction plan.
---

# RPC Route Analyzer

Use when reviewing, simplifying, or planning a Hominem RPC route in
`services/api/src/rpc`. The goal is predictable transport adapters, not line
count.

## Target route shape

RPC routes should normally only: (1) read authenticated request context, (2)
validate params/query/body with the route schema, (3) call one application
service operation, (4) adapt the typed result to HTTP, JSON, or SSE.

Repositories do persistence. Application services own business workflows,
transactions, provider calls, retries, cancellation, event publication, and
coordination between repositories. `@hominem/chat` owns chat domain types, state
transitions, semantic event contracts, projections, and pure interpretation. RPC
packages own client transport helpers and transport types; they are not a second
domain layer.

## Analysis workflow

1. Read repository/directory `AGENTS.md` files, relevant governing docs, package
   scripts, and `git status`. Preserve unrelated changes.
2. Establish the route family and all sibling routes. Inspect the route's
   schemas, middleware, callers, application services, repositories, provider
   adapters, event streams, DTO mappers, and focused tests.
3. Measure the route, but size is not proof: record length, handler count,
   repeated workflow blocks, direct dependency count, local helper count.
4. Trace every handler request-entry to response-completion. Record inputs,
   state reads/writes, external effects, transaction boundaries, errors, and
   lifecycle decisions per operation.
5. Mark every crossed architectural seam with exact file/line evidence.
6. Assign each operation a better home: prefer an existing service/domain
   function; propose a new one only for a coherent workflow boundary.
7. Compare sibling entry points (send, start, regenerate, retry, confirmation,
   cancel, replay, streaming). Identify duplicated lifecycle logic and define the
   single service operation that should own it.
8. Produce the finding ledger and staged extraction plan. Do not edit files
   during analysis unless the user requests implementation.

Useful searches:

```bash
rg -n "\.post\(|\.get\(|\.patch\(|\.delete\(" services/api/src/rpc
rg -n "db\.|Repository|runInTransaction|transaction|JSON\.parse|JSON\.stringify" <route>
rg -n "fetch\(|callTool|provider|AbortController|retry|cancel|publish|appendEvent" <route>
rg -n "to[A-Z][A-Za-z]+Dto|zValidator|streamSSE|ReadableStream|upgradeWebSocket" <route>
```

## Seam taxonomy

A crossing is not automatically wrong; the report must explain why the route is
the wrong owner or why it is a valid framework-boundary exception.

- **Transport** — Hono context, status/headers/cookies, JSON, SSE, body reading,
  stream lifecycle.
- **Auth** — session extraction, owner/capability checks, resource access policy.
- **Input contract** — schema validation, coercion, cursor parsing, JSON
  decoding, malformed-input policy.
- **Application workflow** — multi-step decisions, branching, retries,
  confirmation, cancellation, idempotency, lifecycle transitions.
- **Transaction/consistency** — transaction creation, commit ordering, rollback,
  durable event ordering, terminal races.
- **Persistence** — direct Kysely calls, row decoding, JSON mapping,
  repository-specific cleanup, persistence DTO construction.
- **Domain** — state-machine transitions, semantic events, projections, replay
  interpretation, invariants, tool-call reconstruction.
- **Integration** — provider SDKs, MCP/tool calls, queues, event buses, storage,
  speech, external effects.
- **Streaming/recovery** — live publication, replay cursors, deduplication,
  reconnect behavior, abort handling, completion.
- **Presentation mapping** — client DTO shape, legacy aliases, view formatting,
  platform-specific response semantics.
- **Observability** — logging, tracing, metrics, correlation IDs, diagnostic
  boundaries.

## Strong indicators of misplaced route logic

Flag with evidence, not as automatic violations:

- Imports both repositories and provider/integration clients, or opens
  transactions / decides commit-rollback ordering.
- Loops provider turns, tool execution, or confirmation decisions.
- Multiple routes repeat generation/cancellation/retry/terminal handling.
- Parses durable domain events or owns replay cursor semantics/dedup state.
- `JSON.parse`/`JSON.stringify` on a domain payload instead of a typed parser.
- Builds domain records, tool effects, or event payloads manually.
- Broad error catch decides product-visible failure behavior, or maps DB rows
  directly to client DTOs.
- `packages/rpc` contains domain state transitions or server workflow logic.
- A route/service calls `getOwnedOrThrow` before a repository method that already
  scopes its query by owner (redundant DB round trip; see `hominem-database`).

Preserve route-local code that is genuinely transport-specific: input
validation, HTTP status/headers, async iterable → SSE adaptation, or translating
a typed service error into the API error envelope.

## Ownership matrix

| Current operation | Crossed seam | Current owner | Correct owner | Why | Observable evidence |
| ----------------- | ------------ | ------------- | ------------- | --- | ------------------- |

Destination rules:

- Request parsing and HTTP response adaptation stay in the RPC route.
- Resource authorization belongs in the application service or repository
  boundary per existing convention.
- A single resource mutation belongs in a repository; cross-resource workflow in
  an application service.
- Domain decisions and semantic event transitions belong in `@hominem/chat`.
- Provider/MCP/storage calls belong behind application/integration services.
- Durable event append, replay, terminal ordering belong behind the generation
  application service and repositories.
- DTO mapping belongs in a mapper close to the API boundary unless the shape is
  the domain contract.
- SSE framing belongs in a small transport adapter and must not own domain
  state.

## Required report

Start with verdict: `thin`, `mixed`, or `workflow embedded in route`. Then:

1. **Route contract** — method/path, validated input, auth, response/stream
   contract, sibling routes.
2. **Seam ledger** — every non-trivial crossing with exact evidence.
3. **Ownership matrix** — operation, boundary, proposed home, rationale,
   completion evidence.
4. **Duplication map** — repeated logic across handlers/routes/packages and the
   one service/domain operation that should replace it.
5. **Target route shape** — short pseudocode outline of the thin adapter.
6. **Ordered extraction plan** — dependency-safe steps preserving behavior until
   parity evidence exists.
7. **Tests/acceptance evidence** — route contract, service, repository,
   replay/stream tests, plus browser/mobile evidence when affected.
8. **Open decisions** — only decisions that materially change ownership or
   behavior; label `OPEN — USER DECISION REQUIRED`.

High-confidence finding format:

```text
File(s):
Pattern:
Evidence:
Behavior preserved:
Proposed action:
Correct owner:
Observable completion evidence:
Confidence: high | medium | low
```

Never recommend moving logic just because a route is long; never invent a new
service per helper. Group around coherent workflows and state ownership, and
preserve authorization, error semantics, idempotency, ordering, and streaming
behavior.

## Validation

Analysis-only: `git diff --check` if a report/plan changes; route-wide searches
confirming sibling coverage; focused test/source inspection per proposed seam;
explicitly list behavior not proven by static inspection. If implementation is
requested: narrowest route/service tests, then package typecheck, lint,
formatting, and the Hominem evidence checklist.
