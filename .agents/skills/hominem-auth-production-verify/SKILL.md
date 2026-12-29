---
name: hominem-auth-production-verify
description: Verify production Web/Omiro authentication after changing auth config or deployment topology. Use after touching HOMINEM_INTERNAL_API_URL, VITE_PUBLIC_API_URL, PUBLIC_APP_URL, Better Auth cookie settings, or the active API/Web topology.
---

# Hominem production auth verification

Ownership, cookie contract, and network-boundary rules live in the header of
`services/api/src/auth/better-auth.ts` — read it if unsure which URL a caller
should use. Hostnames and route expectations live in the private Notion
production reference.

Run after changes to auth config or deployment topology: env edits
(`HOMINEM_INTERNAL_API_URL`, `VITE_PUBLIC_API_URL`, `PUBLIC_APP_URL`), Better
Auth cookie settings, or Fly app/network changes affecting the active API and
Web apps.

## Verify

1. Visit a protected Web/Omiro route in a browser; confirm it redirects to the
   hosted API `/login` page at the Notion origin.
2. Submit the OTP; confirm the API response sets Better Auth session cookies
   (`Domain=.ponti.io`, `Secure`, `HttpOnly`, `SameSite=Lax`) accepted by the
   browser.
3. Revisit the protected route; confirm it loads instead of redirecting back to
   sign-in.
4. Confirm the app server's session/data calls reach the API directly (private
   Fly `*.internal`) without Cloudflare. A post-OTP redirect loop means SSR is
   calling the public URL.

## Diagnosis

- Use HTTP status patterns and aggregate session data only. Never log, copy, or
  inspect OTPs, session tokens, or cookie values.
- If step 3 fails after a successful step 2, suspect SSR is using
  `VITE_PUBLIC_API_URL` (or its fallback) instead of `HOMINEM_INTERNAL_API_URL`;
  see the network table in `services/api/src/auth/better-auth.ts`.
- `HOMINEM_INTERNAL_API_URL` must never fall back to the public URL. A missing
  production value should stop the app, not route SSR checks through
  Cloudflare.
