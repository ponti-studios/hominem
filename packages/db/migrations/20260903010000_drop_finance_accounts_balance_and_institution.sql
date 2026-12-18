-- +goose Up
-- +goose StatementBegin

ALTER TABLE app.finance_accounts
  DROP COLUMN IF EXISTS current_balance,
  DROP COLUMN IF EXISTS institution;

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin

ALTER TABLE app.finance_accounts
  ADD COLUMN IF NOT EXISTS current_balance numeric(14,2),
  ADD COLUMN IF NOT EXISTS institution text;

-- +goose StatementEnd
