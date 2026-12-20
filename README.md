# Hominem

Hominem is one product with one brain. The API (`services/api`) owns identity, data and
orchestration. Omiro, Web, the CLI and MCP clients are just different ways of talking to it, not
separate products with their own smarts.

## What's in here

| Path | What it is |
| --- | --- |
| `apps/omiro` | iOS app (Expo / React Native, Apple-only) plus its Watch companion. See [its README](apps/omiro/README.md). |
| `apps/web` | React Router web app. Finance and Career are sub-apps inside it. See [its README](apps/web/README.md). |
| `services/api` | Hono HTTP server + BullMQ workers. Auth authority, data, chat generation, speech, MCP. |
| `services/evals` | promptfoo evals for assistant behavior, extraction and MCP tool use. |
| `services/proactivity` | Goal-centered proactive evaluation engine (contracts only, not wired in yet). |
| `packages/*` | Shared libraries: `db`, `rpc`, `chat`, `env`, `ai`, `storage`, `queues`, `telemetry`, `utils`, `cli`, and friends. |
| `packages/hominem-auth` | Standalone Swift auth package (email OTP, session store, SwiftUI sign-in). |
| `packages/waveform-react-native` | Expo binding for the native voice orb Omiro uses. |
| `plugins/hominem-mcp` | Claude Code plugin that points at the API's MCP server. |
| `.agents/skills` | Runbooks for agents (setup, database, release, evidence). Symlinked into `.claude/skills`. |

Dependencies flow one way: apps into shared packages, and packages into `services/api` only when
they really need the backend. Clients get the API's types through `@hominem/api/types`, never its
runtime.

## Get going

You need Node 24.18+, pnpm 11, [just](https://github.com/casey/just), and Docker for the local
databases.

```bash
pnpm install
pnpm dev                 # api + web through the portless proxy (https://*.hominem.localhost)
```

A fresh worktree needs its git-ignored `.env` files bootstrapped before `pnpm dev` works, and the
portless proxy needs a one-time root-owned service. Both are walked through in the
[`hominem-development` skill](.agents/skills/hominem-development/SKILL.md), which is also where
the full command reference lives.

Everyday commands:

```bash
pnpm run check           # the full pre-push gate: dts, lint, build, typecheck, test
pnpm format              # oxfmt
just --list              # db, deploy, evals, mcp, mobile, ui, ... modules
just db migrate          # apply migrations; `just db codegen` regenerates types
just mobile rebuild      # Omiro: generate iOS project, build, install, launch
```

`@ponti-studios/ui` comes from GitHub Packages, which wants a token even for reads. Put it in your
user `~/.npmrc` (never in the repo):

```text
//npm.pkg.github.com/:_authToken=YOUR_TOKEN
```

## Where the docs live

With the code. Boundaries are explained in the header comment of the file that owns them (start
with `services/api/src/auth/better-auth.ts`, `services/api/src/application/billing.ts`,
`apps/web/app/domains.tsx` and `tsconfig.base.json`). Package and app READMEs only cover setup.
The rules every change follows are in [AGENTS.md](AGENTS.md). Plans, status and unbuilt design
decisions live in Linear (team `ponti studios`), and production operations live in the private
operations reference in Notion.

## What we believe

- **Capture first.** You should be able to type, talk, attach something or pick work back up
  without configuring anything.
- **Name real things.** No metaphors or invented categories hiding ordinary work.
- **AI earns its spot.** It's there for a visible outcome (clearer text, a continued
  conversation, tasks you can inspect and change), never as a replacement for state, authority or
  recovery.
- **Recoverable.** Before adding a feature, ask what the person can recover when automation, the
  network or a permission fails.
- **Show the decision, not the data.** Every screen should answer "what do I do here and why?"
- **Precise over decorative.** Rectangles, readable structure and purposeful controls beat
  rounded-everything and chrome that doesn't help anyone act.
- **One home per responsibility.** Explicit interfaces between parts, and no layers that only
  rename imports.
