-- +goose Up
-- +goose StatementBegin

ALTER TABLE app.finance_accounts
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin

ALTER TABLE app.finance_accounts
  DROP COLUMN IF EXISTS archived_at;

-- +goose StatementEnd
