# @hominem/db

The Postgres schema (Kysely, Goose migrations) and repositories. The package exposes compiled
runtime and types only, so never import from `@hominem/db/src/*` (those paths aren't exported).
Work here starts with the `hominem-database` skill.

## What consumers may import

- `@hominem/db/ai`, `/career`, `/chats`, `/core`, `/errors`, `/files`, `/finance`, `/notes`,
  `/tasks`, `/transaction`, `/types`, `/vector`: the explicit entry points. Prefer these.
- `@hominem/db/schema/*`: compiled schema objects (`build/schema/*.schema.js`).
- `@hominem/db/types/*`: type-only imports (`build/schema/*.types.d.ts`). Use these for
  `import type`.

```ts
import { TaskRepository } from '@hominem/db/tasks';
import { db } from '@hominem/db/core';
import type { AppTasks } from '@hominem/db/types';
```

Only server-owned code imports this package. Generate types with `just db codegen`, never by hand.

## Migrations

- Goose, flat and chronological: `YYYYMMDDHHMMSS_<domain>_<change>.sql`. The timestamp orders
  execution and the suffix says what it does. `just db create <name>` makes one (lowercase words
  separated by underscores).
- One concern per file. If a migration mixes schema creation, backfills, indexes, policies and
  triggers, split it.
- Name the schema effect, not the mood. No "hardcore" or "enrich".
- Run them with `just db migrate` (add `test` for the test database), then `just db codegen`.
