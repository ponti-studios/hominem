# Instagram connector

Read-only Instagram profile data for `hominem instagram`.

Instagram has no personal API. Its session cookie (`sessionid`) is HttpOnly, so
a cookie harvest cannot authenticate requests. Reads execute inside the
signed-in Chrome instance through the Browser MCP daemon.

## Requirements

- Chrome signed in to `instagram.com`
- Browser MCP daemon on port 9010
- `IG_CLI` pointing at the `ig` toolkit; `IG_BROWSER_BIN` or the daemon on `PATH`

## Commands

- `profile <handle>` — full name, follower/following/post counts, bio.
  The returned handle is checked against the request; a mismatch fails.
- `me` — resolves the viewer handle from the homepage, then reads that profile.

All output is one JSON object per call. Every invocation writes one `events`
row in `~/.hominem/agent.db` under connector `instagram`, including browser
transport failures.

## Transport

Each invocation opens an MCP stdio client, navigates the automation tab, runs
one page eval, and closes the tab. The total timeout is 60 seconds. Failures
carry diagnostics (title, href, link count) in the JSON payload.

## Data source

Profile data comes from the server-rendered SEO meta description:

```text
9 Followers, 31 Following, 38 Posts - Full Name (@handle) on Instagram: "bio"
```

Counts remain formatted strings. Evals extract raw text only; parsing happens
in the toolkit. A missing or unparseable meta is a failure: the page was not a
profile.

## Authentication

The connector manages no credentials. The browser session is the credential;
the toolkit never reads, stores, or prints cookies. If `me` reports no viewer
handle, sign in to `instagram.com` in Chrome and retry.

## Unsupported routes

- `/api/v1/users/web_profile_info/` — returns 404 with the not-logged-in HTML.
- `/api/graphql` — opaque, rotating document ids; not a durable contract.
- In-page monkey-patching — full page loads discard the patch before capture.

Do not build against these.

## Limits

- Read-only: `profile` and `me` only. No mutations.
- `me` handle discovery is heuristic; read the diagnostics instead of retrying
  blindly.
- Private profiles parse identically; `is_private` is not exposed.
- One automation tab: do not run concurrent browser-transport commands.
- An empty or failed result is reported as such; never synthesize content.
