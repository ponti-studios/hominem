# Hominem Web

The React Router web app. Finance and Career live inside it as sub-apps (`app/modules/<domain>`),
and `app/domains.tsx` holds the contract for how a domain plugs in.

## Run it

```bash
pnpm install
pnpm dev        # from the repo root, or in this folder
```

Under `pnpm dev` the app runs behind the portless proxy at `https://web.hominem.localhost` and
talks to the API at `https://api.hominem.localhost`. Proxy setup and new-worktree `.env`
bootstrapping are in the [`hominem-development` skill](../../.agents/skills/hominem-development/SKILL.md).
If pages come up with no data, the API probably isn't running (`pnpm --filter @hominem/api dev`).

| Need | Run |
| --- | --- |
| Dev server | `pnpm dev` |
| Production build / serve it | `pnpm build` / `pnpm start` |
| Typecheck (runs `react-router typegen` first, so route types are fresh) | `pnpm typecheck` |
| Lint / format | `pnpm lint` / `pnpm format` |
| Unit and component tests | `pnpm test` |

The full gate before you push is `pnpm run check` from the repo root.

## Browser E2E

With the API running in scripted mode and the web app up, create the disposable signed-in sessions
and run Playwright:

```bash
eval "$(pnpm --filter @hominem/api --silent e2e:setup 2>/dev/null | grep 'export ')"
pnpm --filter @hominem/web test:e2e
```

The suite uses the services that are already running and doesn't start or stop them. Set `WEB_URL`
to aim it at a different local web URL.

## Where things are

- `app/` has the route modules and UI, `public/` static assets, and `build/` generated output.
- [`react-router.config.ts`](react-router.config.ts) and [`vite.config.ts`](vite.config.ts) are the
  framework and build wiring.
- Auth works through the API's hosted login. See the header of
  `services/api/src/auth/better-auth.ts`.
