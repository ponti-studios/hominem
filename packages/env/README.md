# @hominem/env

Validated environment access, shared schema fragments and brand identity for the monorepo.

SSR code can't read `import.meta.env`, and browser code can't read `process.env`. Mixing them with
`||` fallbacks once sent SSR loaders to `http://localhost:4040` in production. This package gives
each app one lazily validated env object per context instead.

## Use it

Each app defines its own schemas next to its env loader, composing the domain fragments this package
exports (`database`, `ai`, `email`, `storage`, `redis`, `runtime`, `brand`).

```typescript
// apps/my-app/app/lib/env.ts
import * as z from 'zod';
import { createClientEnv, createServerEnv } from '@hominem/env';

const clientSchema = z.object({ VITE_API_BASE_URL: z.url() });
const serverSchema = z.object({ DATABASE_URL: z.url(), VITE_API_BASE_URL: z.url() });

export const clientEnv = createClientEnv(clientSchema, 'myAppClient');
export const serverEnv = createServerEnv(serverSchema, 'myAppServer');
```

```typescript
import { clientEnv, serverEnv } from '~/lib/env';

const apiUrl = clientEnv.VITE_API_BASE_URL; // browser code
const dbUrl = serverEnv.DATABASE_URL; // loaders, server code
```

- `createClientEnv(schema, context?)` validates `import.meta.env` and throws if touched in a Node
  or server context.
- `createServerEnv(schema, context?)` validates `process.env` and throws if touched in the browser.
- Both validate on first property access, not at import, so SSR and tests don't crash on import.
- A failure throws `EnvValidationError` with the `context` name and a list of `{ path, message }`
  issues.

## Naming

Only client-safe values get the `VITE_` prefix (`VITE_API_BASE_URL`). Secrets and server-only
credentials never do. They belong in server schemas read from `process.env`.
