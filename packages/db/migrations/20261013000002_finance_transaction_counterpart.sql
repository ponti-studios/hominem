-- +goose Up
-- +goose StatementBegin

ALTER TABLE app.finance_transactions
  ADD COLUMN IF NOT EXISTS counterpart_id uuid
    REFERENCES app.finance_transactions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS app_finance_transactions_counterpart_idx
  ON app.finance_transactions (counterpart_id)
  WHERE counterpart_id IS NOT NULL;

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin

DROP INDEX IF EXISTS app.app_finance_transactions_counterpart_idx;
ALTER TABLE app.finance_transactions DROP COLUMN IF EXISTS counterpart_id;

-- +goose StatementEnd
