-- +goose Up
-- +goose StatementBegin

CREATE TABLE IF NOT EXISTS app.billing_subscriptions (
  user_id text PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
  tier text NOT NULL CHECK (tier IN ('core', 'ai')),
  status text NOT NULL CHECK (
    status IN (
      'active',
      'trialing',
      'past_due',
      'unpaid',
      'canceled',
      'incomplete',
      'incomplete_expired',
      'paused'
    )
  ),
  stripe_customer_id text NOT NULL,
  stripe_subscription_id text NOT NULL UNIQUE,
  price_pence integer NOT NULL CHECK (price_pence > 0),
  founding boolean NOT NULL DEFAULT false,
  current_period_end timestamptz NOT NULL,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS billing_subscriptions_founding_idx
  ON app.billing_subscriptions (founding)
  WHERE founding;

CREATE TABLE IF NOT EXISTS app.billing_usage_events (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('chat', 'skill')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS billing_usage_events_user_kind_created_idx
  ON app.billing_usage_events (user_id, kind, created_at);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE IF EXISTS app.billing_usage_events;
DROP TABLE IF EXISTS app.billing_subscriptions;
-- +goose StatementEnd
