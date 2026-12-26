---
name: hominem-rewrite
description: >
  Rewrite an existing Hominem service or domain so it is smaller and simpler: one definition per
  shape, resource routes, one small function per operation, behaviour pinned by tests. Use when
  cleaning up, refactoring or redesigning code that already works. For adding a new resource use
  hominem-resource.
---

# Rewrite a Hominem domain

One domain per pull request. The goal is less code that is easier to read, not the same code in
more files.

## 1. Measure

Before editing, note for the domain:

- lines of code, and the longest functions
- every shape typed out more than once (database, API, web, Omiro)
- routes named after actions, and functions that switch on a `kind`
- every caller of each route and function, including app builds already installed

## 2. Pin behaviour

Write tests through the routes against the real test database, and see them pass on the old code.
For behaviour you are changing on purpose, write the test first and see it fail. Cover refusals:
missing, someone else's, duplicate, over a limit, and the same request sent twice.

High line coverage does not pin output. For a read-heavy domain, temporarily record the full result
of every read on the old code and compare it with the new, without committing the harness. Fix
random IDs in the fixtures first, or ties sort differently on each run.

## 3. Design the routes

Skip this for a domain served only over MCP; keep tool names and schemas unchanged there.

- Paths name things; the method says what happens: `PATCH /items/:id`, not `POST /items/:id/count`.
- One route, one validator, one function for each operation. No `kind` field and no `switch`.
- A write that would do harm if it arrived again later takes an `Idempotency-Key`, or a client ID
  (`PUT /meals/:id`). Setting a value counts: a late retry overwrites newer changes.
- Before replacing a route, list what the old one guaranteed, retries included, and test each.
- 400 for invalid input, 404 for missing, 409 for a conflict. A database constraint must not be
  the thing that reports it, because that is a 500.
- Return what changed, not the whole collection.

## 4. One definition per shape

- A Zod schema is the definition; derive its type with `z.output`.
- A schema that both a database package and the API need lives in that package's contracts file
  (`@hominem/db/health/contracts`). Otherwise it lives in `services/api/src/schemas`.
- Web and Omiro derive their types from the routes (`packages/rpc/src/types`), never by hand.

## 5. Delete

- Checks the validator already makes, once you have confirmed every caller goes through it.
- Files that only regroup or re-export functions.
- Repeated helpers: search before writing one.
- Unit tests of internals that the route tests now cover.

A function that needs headings to follow is several functions. A separate file of "pure rules"
stays only if something uses the rules apart from the queries.

## 6. Check and report

- Run the full gate (`hominem-workflow`).
- Report lines added and removed, with and without tests. If the domain grew, say why.
- List every breaking change and who it breaks. An Omiro route change needs a new build.
- A "has no exported member" error after adding a file to a shared package means the injected copy
  in `node_modules` is stale; rebuild the package and reinstall.

## Worked example

Health kitchen: `services/api/src/rpc/routes/health.kitchen.ts`, its test, and
`packages/db/src/services/health/kitchen.*.ts`. Health is not finished: `HealthRepository` still
only regroups functions, so do not copy that part.
