-- +goose Up
-- +goose StatementBegin


ALTER TABLE app.finance_transactions
  ADD COLUMN IF NOT EXISTS recurring boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_finance_transactions_recurring
  ON app.finance_transactions(user_id, posted_on DESC)
  WHERE recurring = true;

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin

DROP INDEX IF EXISTS app.idx_finance_transactions_recurring;

ALTER TABLE app.finance_transactions
  DROP COLUMN IF EXISTS recurring;

-- +goose StatementEnd
