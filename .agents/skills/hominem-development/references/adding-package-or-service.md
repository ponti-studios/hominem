# Adding a package, app or service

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
3. Add `"build": "tsrs -p tsconfig.json"` if it's missing. Your `references`, and anything
   referencing you, need real declaration output or `tsrs --noEmit` fails with "Output file has not
   been built from source file".
4. Register yourself in the root `tsconfig.json` `references`, but only if `outDir` is set. A
   referenced project with no `outDir` makes `tsrs -b` ignore `noEmit` and write `.js` and `.d.ts`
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
