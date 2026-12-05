# Hominem API

A Hono API with shared authentication, data access, and worker integrations.

## Quick Start

```bash
just setup
pnpm --filter @hominem/api dev
```

## How To Think About The Commands

| Need                    | Run                                      | When to use it                          |
| ----------------------- | ---------------------------------------- | --------------------------------------- |
| Start local development | `pnpm --filter @hominem/api dev`         | Normal day-to-day API work              |
| Check the API           | `pnpm lint --filter=@hominem/api...` etc | Before commits and PRs                  |
| Run API tests           | `pnpm test --filter=@hominem/api...`     | Run the test profile and API test suite |
| Format repo code        | `pnpm format`                            | Apply formatting                        |
| Check formatting        | `pnpm format:check`                      | Validate formatting without edits       |

## Daily Workflow

For most API changes, the loop is simple:

1. Start with `pnpm --filter @hominem/api dev`.
2. Run `pnpm lint --filter=@hominem/api... && pnpm typecheck --filter=@hominem/api... && pnpm build --filter=@hominem/api... && pnpm test --filter=@hominem/api...` before you stop.

## Workflow Guide

### Local Development

`pnpm --filter @hominem/api dev` starts the API in watch mode through Turbo.

The API process listens on port `4040`; browser-facing development traffic uses
the Portless URL `https://api.hominem.localhost`.

For local Browser chat and auth verification, two switches control the mocks:

- Email: set `ENV=scripted` in the API environment and restart the API.
  Captured OTPs are written to the scripted mailbox.
- AI: set `USE_SCRIPTED_AI=true` in the API environment and restart it
  (default `false`, so you get real OpenRouter). `.env.scripted` sets it for
  the scripted e2e API.

Scripted AI uses deterministic local responses at
the OpenRouter HTTP boundary, including collection tool calls and their
post-approval completion. The following exact message markers expose the
timing needed by the Browser playbook:

- `__MAESTRO_SLOW_STREAM__` holds the reply for 9 seconds, long enough for a
  simulator flow to reach the stop button and still under the 10 second provider
  idle timeout.
- `SCRIPT:CANCEL_BEFORE` delays provider response so cancellation can win before
  execution.
- `SCRIPT:STREAM`, `SCRIPT:DISCONNECT`, `SCRIPT:REPLAY`, and `SCRIPT:ACTIVE_RELOAD`
  stream response frames with deterministic gaps for cancellation,
  disconnect, and replay/reload handoff checks.

These controls only exist in the local scripted provider; they do not alter
production provider behavior. The scripted provider is rejected when
`NODE_ENV=production`; leave `USE_SCRIPTED_AI` unset and omit `ENV=scripted`
for normal provider traffic.

### Testing

`pnpm test --filter=@hominem/api...` supplies the checked-in test database and auth test
profile. Do not run the API test script directly against an ambient `DATABASE_URL`.

### Quality And Type Safety

`pnpm format:check`, `pnpm lint`, `pnpm typecheck --filter=@hominem/api...`,
`pnpm build --filter=@hominem/api...`, and `pnpm test --filter=@hominem/api...` together
cover format checking, linting, typechecking, building, and tests.
Use `pnpm lint:fix` or `pnpm format` for the two source-modifying operations.

## Configuration Model

The important API files are:

- [package.json](package.json) for scripts.
- [src/index.ts](src/index.ts) for server startup.
- [test/](test) for test setup and helpers.
- [vitest.config.mts](vitest.config.mts) for unit tests.

## Troubleshooting

### Port 4040 Is Busy

`pnpm dev` already clears the port before starting, but you can check for a stuck process if the server still fails to start.

## File Layout

The main API entry points are:

- [src/](src) for the server and routes.
- [test/](test) for test setup and support files.
- [Dockerfile](Dockerfile) for container builds.

If you are unsure where to start, use `pnpm --filter @hominem/api dev` and then follow the command table above.
