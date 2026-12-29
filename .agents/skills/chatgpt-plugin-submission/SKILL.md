---
name: chatgpt-plugin-submission
description: Verify and prepare the Hominem ChatGPT (OpenAI Apps) plugin for public submission — challenge/discovery checks, publisher requirements, and reviewer test cases. Use when working on the OpenAI Apps Plugin Directory submission or debugging its OAuth/MCP discovery endpoints.
---

# Hominem ChatGPT plugin submission

MCP-only at `https://api.ponti.io/api/mcp`. Users connect through the Plugin
Directory with Hominem OAuth and never configure MCP URLs, client IDs, or
callback URLs. Listing copy, decisions, and open questions:
[references/submission.md](references/submission.md). Reviewer test cases:
[references/test-cases.md](references/test-cases.md) — run them before
submission.

## Before connecting / submission

Set the production API secret `OPENAI_APPS_CHALLENGE` to the exact token from
the OpenAI Apps portal, redeploy the API, then verify:

```bash
curl -fsS https://api.ponti.io/.well-known/openai-apps-challenge
curl -fsS https://api.ponti.io/.well-known/oauth-protected-resource/api/mcp
```

The first must return the challenge as plain text; the second the Hominem MCP
resource metadata. Never commit the challenge value.

For private web testing: enable Developer Mode in ChatGPT, create a custom app
with MCP URL `https://api.ponti.io/api/mcp`, review the discovered tools, and
complete the Hominem email-OTP login/consent flow.

## Publisher requirements checklist

- Verify the Hominem developer/business identity in the OpenAI Platform.
- Ensure the submitting organization has Apps Management write access.
- `OPENAI_APPS_CHALLENGE` is set in the production API environment with the
  portal token, and the well-known endpoint returns it as plain text (re-check
  after every redeploy — a stale secret silently blocks submission).
- Confirm OAuth request scope against [references/submission.md](references/submission.md)
  before submitting. The server advertises `openid profile email offline_access`
  plus every scope in `MCP_SCOPES` (`services/api/src/scopes.ts`); the plugin's
  tools are career-only, so request `career:read career:write` unless the
  listing says otherwise.

## After directory approval

Test from the Plugin Directory on ChatGPT web, iOS, and Android — not Developer
Mode. Do not claim mobile support until that passes; availability varies by app
and surface.

## Reviewer test cases

Walk every case in [references/test-cases.md](references/test-cases.md) against
a review-safe authenticated account: positive career tools (engagements,
applications, education, social links) scoped to that user; cross-user access
refused; unsupported external actions explained; unconfirmed destructive
actions blocked. A review-safe account/auth path (no MFA, SMS, email
confirmation, or private-network access) is still an open decision — flag it if
you hit it during a submission pass rather than working around it silently.
