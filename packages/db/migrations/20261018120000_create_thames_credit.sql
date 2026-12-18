-- +goose Up
-- +goose StatementBegin

CREATE TABLE app.credit_ledger (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('grant', 'topup', 'adjust')),
  amount_pence integer NOT NULL CHECK (amount_pence <> 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX credit_ledger_user_idx ON app.credit_ledger (user_id, created_at);

CREATE UNIQUE INDEX credit_ledger_one_grant_idx ON app.credit_ledger (user_id) WHERE kind = 'grant';

CREATE TABLE app.credit_payments (
  stripe_session_id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  amount_pence integer NOT NULL CHECK (amount_pence > 0),
  credit_pence integer NOT NULL CHECK (credit_pence > 0),
  status text NOT NULL CHECK (status IN ('credited', 'refunded_not_uk')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX credit_payments_user_idx ON app.credit_payments (user_id, created_at);

CREATE TABLE app.credit_state (
  user_id text PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
  low_notified_at timestamptz
);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE IF EXISTS app.credit_state;
DROP TABLE IF EXISTS app.credit_payments;
DROP TABLE IF EXISTS app.credit_ledger;
-- +goose StatementEnd
