-- +goose Up
-- +goose StatementBegin
ALTER TABLE app.credit_payments
  ADD COLUMN confirmation_claimed_at timestamptz,
  ADD COLUMN confirmation_sent_at timestamptz;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
ALTER TABLE app.credit_payments
  DROP COLUMN IF EXISTS confirmation_sent_at,
  DROP COLUMN IF EXISTS confirmation_claimed_at;
-- +goose StatementEnd
