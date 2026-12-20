# Claude instructions

[AGENTS.md](AGENTS.md) is the one source of truth for working in this repo, Claude included. Read
it first. This file only flags the few things that bite hardest.

- **Dev services:** you may start them yourself when you need to test something. The portless proxy,
  the worktree `.env` bootstrap and how to run each service are in the `hominem-development` skill,
  so read that before telling anyone a service "won't start" in a new worktree.
- **Web auth:** it's all explained in the header of `services/api/src/auth/better-auth.ts`. Browsers
  use the API's hosted login and the public API URL, and server-side session and data calls use the
  private URL (Fly `*.internal` in production).
- **Done means checked:** before you call anything finished, run the full gate (tests, typecheck,
  lint, format) for every affected package and its dependents, and fix every failure you find,
  even ones you didn't cause. The exact rules are "Validation" and "Existing failures" in
  [AGENTS.md](AGENTS.md).
- **You don't pick product behavior.** Navigation, information architecture and root destinations
  are the user's call. See "Decision authority" in [AGENTS.md](AGENTS.md).
