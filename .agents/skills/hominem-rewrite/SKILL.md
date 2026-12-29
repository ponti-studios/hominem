---
name: hominem-rewrite
description: >-
  Rewrite an existing Hominem service or domain so it is smaller and simpler: one definition per shape, resource routes, one small function per operation, behaviour pinned by tests. Use when cleaning up, refactoring or redesigning code that already works. For adding a new resource use hominem-resource.
---

# Rewrite a Hominem domain

One domain per pull request. The goal is less code that is easier to read, not
the same code in more files.

## 1. Measure

Before editing, note for the domain:

- lines of code and longest functions
- every shape typed more than once (database, API, web, Omiro)
- routes named after actions, and functions that switch on a `kind`
- every caller of each route/function, including already-installed app builds

## 2. Pin behaviour

Write route tests against the real test database; see them pass on the old code.
For intentional behavior changes, write the test first and see it fail. Cover
refusals: missing, someone else's, duplicate, over a limit, same request twice.

Line coverage is not output proof. For a read-heavy domain, temporarily record
every read's full result on the old code and compare on the new; don't commit
the harness. Fix random fixture IDs first, or ties sort differently each run.

## 3. Design the routes

Skip for an MCP-only domain; keep tool names and schemas unchanged there.

- Paths name things; the method says what happens: `PATCH /items/:id`, not
  `POST /items/:id/count`.
- One route, one validator, one function per operation. No `kind` field, no
  `switch`.
- A write that would harm if replayed later takes an `Idempotency-Key` or
  client ID (`PUT /meals/:id`). Setting a value counts: a late retry overwrites
  newer changes.
- Before replacing a route, list what the old one guaranteed (retries included)
  and test each guarantee.
- 400 invalid input, 404 missing, 409 conflict. A database constraint must not
  be what reports these (that is a 500).
- Return what changed, not the whole collection.

## 4. One definition per shape

- A Zod schema is the definition; derive its type with `z.output`.
- A schema shared by a database package and the API lives in that package's
  contracts file (`@hominem/db/health/contracts`); otherwise in
  `services/api/src/schemas`.
- Web and Omiro derive types from routes (`packages/rpc/src/types`), never by
  hand.

## 5. Delete

- Validator checks made again after confirming every caller goes through it.
- Files that only regroup or re-export functions.
- Repeated helpers (search before writing one).
- Unit tests of internals now covered by route tests.

A function needing headings to follow is several functions. A separate "pure
rules" file stays only if something uses those rules apart from the queries.

## 6. Check and report

- Run the full gate (`hominem-workflow`).
- Report lines added/removed, with and without tests. If the domain grew, say
  why.
- List every breaking change and who it breaks. An Omiro route change needs a
  new build.
- "has no exported member" after adding a file to a shared package means the
  injected `node_modules` copy is stale; rebuild and reinstall the package.

Worked example: health kitchen (`services/api/src/rpc/routes/health.kitchen.ts`,
its test, and `packages/db/src/services/health/kitchen.*.ts`). Health is not
finished — `HealthRepository` still only regroups functions; don't copy that.
