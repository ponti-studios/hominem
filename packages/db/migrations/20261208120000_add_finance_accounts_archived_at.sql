-- +goose Up
-- +goose StatementBegin

-- Archiving only hides an account from the web accounts list. It is separate from
-- lifecycle_status, which reports and MCP tools read.
ALTER TABLE app.finance_accounts
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin

ALTER TABLE app.finance_accounts
  DROP COLUMN IF EXISTS archived_at;

-- +goose StatementEnd
