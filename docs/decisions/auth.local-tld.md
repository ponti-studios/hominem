# Development auth local domain

## Status

Accepted (2026-12-05). Replaces the earlier choice of a public wildcard-DNS domain.

## Context

`pnpm dev` runs behind [portless](https://github.com/vercel-labs/portless), which gives each app a stable HTTPS hostname so several worktrees can run at once. Hosted login (see [authentication](../authentication.md)) needs one session cookie shared by the API and every app, so local dev needs a parent domain that a browser will accept in `Domain=`.

## Decision

Apps run at `https://<name>.hominem.localhost`, and `AUTH_COOKIE_DOMAIN` is `hominem.localhost`.

- Each package's portless name carries the label: `api.hominem`, `web.hominem`.
- Local test identities use the same domain: `test@hominem.localhost`.
- The proxy runs on port 443 as a launchd service: `sudo pnpm exec portless service install`.

## Why this shape

- `.localhost` resolves to the loopback address without outside DNS.
- A cookie for bare `Domain=localhost` is silently dropped. One label deeper, `Domain=hominem.localhost`, is accepted and shared across its subdomains. Verified by signing in through the portless proxy in Chrome and in the Claude desktop browser pane.
- The Claude desktop browser pane loads scripts and styles from `.localhost`, and blocks them from public domains that resolve to loopback.
- It must be HTTPS: the MCP auth plugin refuses plain HTTP for any host other than `localhost` or a loopback IP.

## Consequences

- Never shorten the cookie domain to `localhost`. Sign-in would look successful and then bounce back to `/login`.
- Other local apps that share this session need hostnames under `hominem.localhost`.
- Not verified: Safari, iOS simulators and physical devices.
