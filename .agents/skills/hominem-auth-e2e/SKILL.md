---
name: hominem-auth-e2e
description: Authenticate as the stable test@hominem.localhost account or an isolated synthetic user against the local Better Auth email-OTP flow (curl or browser). Use whenever an end-to-end test needs a logged-in session.
---

# Auth plumbing for local e2e

Shared helpers for a disposable logged-in account, browser login, and teardown.

## Two ways to be logged in

1. **curl + cookie jar** (`lib.sh`/`driver.sh`) — fast, scriptable, no browser;
   use for API/service-layer behavior.
2. **Real browser** — only when the test must see rendered UI (component,
   button, redirect). A curl session cookie is httpOnly and cannot be injected
   via `document.cookie`/JS; the browser must walk its own OTP flow.

Pick (1) whenever possible.

## URLs and database

Under `pnpm dev` (normal; see `hominem-development`), apps run through portless
at `https://api.hominem.localhost` and `https://web.hominem.localhost`. Curl
helpers need `HOMINEM_API_URL=https://api.hominem.localhost`. Plain
`http://localhost:4040` / `:4445` are fallback defaults for non-portless apps;
check which is running. Helpers refuse API URLs except local loopback or
`https://api.hominem.localhost`, so the stable test identity cannot hit remote or
production services.

The API on `:4040` may use `hominem_e2e` (same Postgres server, port 5434)
instead of `hominem`; apply new migrations there too or calls fail with e.g.
`column "external_id" ... does not exist`. Check with `ps eww -p <api pid>`
(mask the password).

## Accounts and safety rail

- Default to the stable `test@hominem.localhost` for any single-identity test:
  `hominem_signin_default` / `driver.sh signin-default`. It persists across
  sessions, is exempt from `hominem_delete_user`, and needs no account-lifecycle
  bookkeeping. Cleanup means deleting the data it created this run, never the
  account.
- Mint a disposable `*-e2e@test.hominem.dev` account only when a test genuinely
  needs a second distinct identity (e.g. owner + invitee). Use the stable account
  as owner.
- **Mandatory rail:** every helper accepts only exactly
  `test@hominem.localhost` or an email ending `@test.hominem.dev`. Never call
  `hominem_signup`/`driver.sh signup` with a real user's email to "act as them" —
  the real logged-in user always acts through the browser, where their session
  lives. `hominem_delete_user` refuses the stable account, takes one exact
  disposable email per call (no glob/pattern), and callers must track only the
  accounts they created.

## Using from a feature driver

```bash
source "$(dirname "${BASH_SOURCE[0]}")/../hominem-auth-e2e/lib.sh"

hominem_signin_default                                  # -> prints userId
jar="$(hominem_cookiejar_for "$HOMINEM_STABLE_TEST_USER")"
curl -sS -b "$jar" "$HOMINEM_API_URL/api/collections/invites"    # authenticated

# only when a second identity is needed:
hominem_signup "invitee-e2e@test.hominem.dev"           # -> prints userId
hominem_delete_user "invitee-e2e@test.hominem.dev"       # teardown
```

`source`, don't shell out per call — a subprocess per account pays unnecessary
curl + bash-startup cost.

## How test OTPs work

The OTP is a real random code with strict compare and no bypass. In local dev/CI
the server captures outbound OTP email to a same-host JSONL mailbox
(`~/.hominem/scripted-mailbox.jsonl`, override with
`HOMINEM_SCRIPTED_MAILBOX`) instead of sending it. Scripted is the default
outside production; the API refuses scripted mode in production; `ENV=scripted`
forces scripted AI and email. Read it with `hominem_read_otp <email>` /
`driver.sh otp <email>`, or `readLatestScriptedOtp` from
`@hominem/utils/scripted-mailbox`. OTPs are single-use: request a fresh code
before every sign-in (the helpers send first). OTPs are never retrievable over
the API.

## Standalone commands

```bash
D=.agents/skills/hominem-auth-e2e/driver.sh
$D signin-default
$D whoami test@hominem.localhost
$D otp test@hominem.localhost          # latest captured OTP (empty if none)

# second identity, only when needed:
$D signup owner-e2e@test.hominem.dev
$D delete-user owner-e2e@test.hominem.dev
```

## Browser login

1. Navigate to `https://web.hominem.localhost` (redirects to hosted login if
   signed out).
2. Click email, type the test email, click Continue.
3. The OTP screen has six single-char boxes. **Bulk typing only fills the first**
   — click the first box, then issue six separate single-character `type` calls
   with digits from `driver.sh otp <email>`. Focus auto-advances. The code is
   single-use; request fresh before each attempt (a re-type fails `INVALID_OTP`).
4. Click Verify — redirects back signed in.

## Browser logout and restoring the real user

The account-menu "Sign out" item has repeatedly failed clicks in the
Claude_Browser pane (Radix menuitem, root cause unconfirmed). Skip it; run via
`javascript_tool`:

```js
fetch('http://localhost:4040/api/auth/logout', { method: 'POST', credentials: 'include' });
```

`driver.sh logout-snippet` /
`hominem_print_browser_logout_snippet` prints the exact string.

If you signed the browser out to test another user, sign back in as the real user
with a fresh OTP (single-use, even for real accounts) before ending the session.
Never leave the browser authenticated as a disposable account.

## Endpoints wrapped

Under `http://localhost:4040/api`, from Better Auth's `emailOTP` plugin
(`services/api/src/auth/better-auth.ts`):

| Method | Path                                    | Notes                                     |
| ------ | --------------------------------------- | ----------------------------------------- |
| POST   | `/auth/email-otp/send-verification-otp` | `{email, type:"sign-in"}`                 |
| POST   | `/auth/sign-in/email-otp`               | `{email, otp}` from scripted mailbox      |
| GET    | `/auth/get-session`                     | current session for cookie jar            |
| POST   | `/auth/logout`                          | browser via `credentials:'include'` fetch |
