# Pre-Push Validation

Before reporting any change complete, and before opening a PR or pushing to main, run from the root:

```bash
pnpm run check
pnpm format:check
```

`pnpm run check` runs `check:dts`, lint, build, typecheck, and test across all workspaces with
`DATABASE_URL` set (see root `package.json`). It does not run `format:check`. Failures you did not
cause are still yours to fix.

Triage failures in this order:

1. **Typecheck** — fix first; it often cascades into lint
2. **Lint** — `pnpm lint:fix` and `pnpm format`
3. **Build** — check missing exports or broken package references
4. **Tests** — ensure the test DB is up and migrations applied (`just db migrate test`)

Iterate scoped to one package and its dependents; never skip a check:

```bash
pnpm lint --filter=@hominem/api...
pnpm typecheck --filter=@hominem/api...
pnpm build --filter=@hominem/api...
pnpm test --filter=@hominem/api...
pnpm format:check --filter=@hominem/api...
```

## Build order after changing a `services/api` route or schema

If the change also touches `apps/web` or `apps/omiro`, API typecheck is not enough — rebuild it
before touching the frontend:

```bash
pnpm --filter @hominem/api build     # regenerates build/rpc/app.d.ts — required
pnpm --filter @hominem/rpc typecheck # or build, if packages/rpc/src/types/*.ts changed too
pnpm --filter @hominem/web typecheck   # only if apps/web consumes the change
pnpm --filter @hominem/omiro typecheck # only if apps/omiro consumes the change
```

Typecheck whichever app(s) changed, not both by default.

Why: `packages/rpc`'s `HonoClient`/`AppType` (and `InferResponseType`/`InferRequestType`) resolve
against the committed `services/api/build/rpc/app.d.ts`, not live source. Skip the build and
frontend code gets a "property doesn't exist on client" error even though that code is unchanged —
the fix is never in the file the error points at.

## Local pre-commit hooks

- `.githooks/pre-commit` — tracked, `core.hooksPath` points here, runs oxfmt on staged files.
- `.git/hooks/pre-commit` — untracked, machine-local, may run `react-doctor --staged --blocking
  warning` and abort. If it blocks, load the `react-doctor` skill.
- Before fixing a react-doctor finding, check it against `.oxlintrc.json` and existing merged code.
  react-doctor does not read `.oxlintrc.json` ("no supported framework detected" means it fell
  back to a generic ruleset) — a finding oxlint already accepts everywhere is a tool-mismatch
  false positive, not a regression. Use `--scope changed` to see only what this change introduced.
