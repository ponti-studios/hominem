grant email by_email:
    pnpm --filter @hominem/api membership grant --email {{ quote(email) }} --by {{ quote(by_email) }}

revoke email by_email:
    pnpm --filter @hominem/api membership revoke --email {{ quote(email) }} --by {{ quote(by_email) }}

# Doctor for local Stripe verification: everything stripe-listen and stripe-test need before they can run.
stripe-setup:
    pnpm --filter @hominem/api stripe-setup

# Forward billing webhooks from Stripe to the local API. Leave it running in its own terminal,
# set the printed whsec_... as BILLING_STRIPE_WEBHOOK_SECRET in services/api/.env, restart the API.
stripe-listen:
    #!/usr/bin/env bash
    command -v stripe >/dev/null || {
        echo 'error: stripe CLI not installed — brew install stripe/stripe-cli/stripe' >&2
        exit 1
    }
    echo '> Forwarding billing webhooks to https://api.hominem.localhost/webhooks/stripe/billing'
    echo '> Set the printed whsec_... as BILLING_STRIPE_WEBHOOK_SECRET in services/api/.env, then restart the API.'
    stripe listen --events customer.subscription.created,customer.subscription.updated,customer.subscription.deleted \
        --forward-to https://api.hominem.localhost/webhooks/stripe/billing

# One-command hosted Test Mode checkout verification: seeds a disposable account, pays with the
# test card, then asserts the webhook-delivered entitlement and allowance. Requires stripe-setup
# green and stripe-listen running. Tier: core, rhodium or iridium.
stripe-test tier:
    #!/usr/bin/env bash
    # Node's fetch does not read the macOS keychain, so hand it the portless CA when present.
    if [ -f "$HOME/.portless/ca.pem" ]; then
        export NODE_EXTRA_CA_CERTS="$HOME/.portless/ca.pem"
    fi
    pnpm --filter @hominem/api stripe-test {{ tier }}

# One-command Test Clock lapse verification: seeds a disposable account, starts a Core
# subscription under a Stripe Test Clock, cancels through the real app, then advances the clock
# past the period end and asserts the fallback to Taster. Requires stripe-setup green and
# stripe-listen running.
stripe-lapse:
    #!/usr/bin/env bash
    # Node's fetch does not read the macOS keychain, so hand it the portless CA when present.
    if [ -f "$HOME/.portless/ca.pem" ]; then
        export NODE_EXTRA_CA_CERTS="$HOME/.portless/ca.pem"
    fi
    pnpm --filter @hominem/api stripe-lapse

# Read-only catalog audit: every launch price, its product, and the account default tax
# category, judged against the same catalog table the app resolves subscriptions from.
# Prefers the STRIPE_LIVE_SECRET_KEY the operator drops into services/api/.env; falls back
# to the test STRIPE_SECRET_KEY, where the live-mode finding fails by design (and the
# account-default one while the test account's default isn't the AIaaS category).
# No local app or webhook listener needed — it talks to Stripe directly.
stripe-audit:
    pnpm --filter @hominem/api stripe-audit
