# Hominem API

The Hono HTTP server and BullMQ workers behind everything else: identity (Better Auth), data,
chat generation, speech, MCP and background jobs. The entry point is `src/index.ts`,
which also runs the jobs when `RUN_WORKERS=true`. Implementation rules are in [AGENTS.md](AGENTS.md).

## Run it

```bash
pnpm --filter @hominem/api dev     # from the repo root
```

It listens on `:4040` and shows up at `https://api.hominem.localhost` under the portless proxy.
Env bootstrapping for a new worktree and proxy setup are in the
[`hominem-development` skill](../../.agents/skills/hominem-development/SKILL.md).

| Need                                                     | Run                                                                                    |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Full build (browser assets, server bundle, declarations) | `pnpm --filter @hominem/api build`                                                     |
| Tests, with the checked-in test DB and auth profile      | `pnpm test --filter=@hominem/api...`                                                   |
| Lint, typecheck, format check                            | `pnpm lint` / `pnpm typecheck` / `pnpm format:check` (with `--filter=@hominem/api...`) |
| Sign in as a dev user                                    | `just otp <email>`                                                                     |

Don't run the test script against an ambient `DATABASE_URL`. Use the filtered command above.
After changing a route or schema, run the full build before touching `apps/web` or `packages/rpc`
(clients read the emitted declarations).

## Scripted mode (no real email or AI)

Two switches, both need an API restart:

- **Email:** `ENV=scripted` captures OTPs in the scripted mailbox. OTPs are never served over HTTP.
- **AI:** `USE_SCRIPTED_AI=true` gives deterministic replies at the OpenRouter HTTP boundary
  (default is `false`, real OpenRouter). `.env.scripted` turns it on for the scripted e2e API.

Scripted AI recognizes a few message markers so flows can hit specific timings:
`__MAESTRO_SLOW_STREAM__` holds the reply for 9 seconds (long enough to reach the stop button,
under the 10 second provider idle timeout), `SCRIPT:CANCEL_BEFORE` delays the provider so a cancel
wins, and `SCRIPT:STREAM`, `SCRIPT:DISCONNECT`, `SCRIPT:REPLAY` and `SCRIPT:ACTIVE_RELOAD` stream
frames with fixed gaps for cancel, disconnect and replay checks. All of this is local-only. The
scripted provider is rejected when `NODE_ENV=production`.

## Troubleshooting

`pnpm dev` clears port 4040 before it starts. If the server still won't come up, look for a stuck
process on that port.
