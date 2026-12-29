# Adding a package, app or service

**Type-only imports don't get a `workspace:*` dependency.** For
`import type { X } from '@hominem/y'`, leave `@hominem/y` out of `package.json` —
Turbo builds its graph from `package.json` edges and can't tell an import is
type-only, so one `import type` drags another package's build/test/lint/typecheck
into every consumer's CI. Add a `paths` alias in your own `tsconfig.json` to the
emitted declaration, never source:

```json
"paths": {
  "@hominem/api/types": ["../../services/api/build/rpc/app.d.ts"]
}
```

Keep it in step with `services/api/package.json`'s `exports` map.
`packages/rpc`, `apps/omiro`, and `apps/web` all do this. Reasoning lives in the
header of `tsconfig.base.json`.

**New runtime package used by other packages:**

1. `tsconfig.json`: `rootDir: "src"`, `outDir: "./build"`,
   `tsBuildInfoFile: "./.cache/tsconfig.tsbuildinfo"` — package-local, never a
   shared cross-package `.cache/` (Turbo can't safely cache outside package dir).
2. `references` must mirror real `package.json` dependencies exactly (composite
   library packages only).
3. Add `"build": "tsrs -p tsconfig.json"` if missing; your references and
   referrers need real declaration output or `tsrs --noEmit` fails with "Output
   file has not been built from source file".
4. Register in root `tsconfig.json` `references` only if `outDir` is set. A
   referenced project with no `outDir` makes `tsrs -b` ignore `noEmit` and write
   `.js`/`.d.ts` into `src/`.

**A package inferring types across other packages** (Hono `typeof app` RPC
pattern, e.g. `services/api`, `packages/rpc`): keep it out of the composite
`references` graph and give it no `references` at all. TypeScript's portable-type
check (`TS2883`) refuses to infer an exported type like `AppType` across a real
composite boundary without an explicit annotation, breaking Hono inference.
Resolve every dependency through plain source or `paths` (`composite: false`);
`services/api` and `packages/rpc` both `paths`-override to
`packages/chat/build/*.d.ts`.

**New deployable app or service:**

1. `Dockerfile` (if deploying via Fly/Docker): follow `services/api/Dockerfile`
   and `apps/web/Dockerfile`. `COPY` only `packages`, `services/api` (if types
   needed), other imported workspace packages, and your directory — never
   `COPY . .`. Install with
   `pnpm install --frozen-lockfile --filter @hominem/<name>...`. The workspace
   scan fails with `ENOENT ... scandir` if a workspace directory is missing, and
   the bundle resolves workspace imports through `exports` `default`, which must
   stay on `src/` or the image has nothing to bundle.
2. `.github/workflows/validate-<name>.yml`, modeled on `validate-web.yml`. Put
   every env var your code and transitive `@hominem/*` deps need in the job
   `env:` block with fake test values (e.g. `DATABASE_URL` if using
   `@hominem/db`, `BETTER_AUTH_SECRET` if anything really imports
   `services/api`). A missing one breaks CI with an unrelated-looking
   `EnvValidationError`. Set up with `./.github/actions/setup-pnpm-workspace`,
   which caches the pnpm store and `.turbo/cache` across branch `validate-*`
   workflows so core packages aren't rebuilt per workflow.
3. `deploy-<name>.yml` (if deployable): trigger on
   `workflow_run: { workflows: [validate-<name>] }` — the workflow `name:` field,
   not filename. Renaming a `validate-*` workflow silently breaks the deploy
   trigger.
