-- +goose Up
-- +goose StatementBegin
UPDATE app.finance_transactions
SET source = 'copilot-money'
WHERE source = 'manual' AND external_id LIKE 'sheet:%';

UPDATE app.finance_transactions
SET source = 'balance-reconciliation'
WHERE source = 'manual'
  AND transaction_type = 'adjustment'
  AND (external_id LIKE 'manual:balance-normalization-%'
    OR external_id LIKE 'manual:account-closed-%'
    OR external_id LIKE 'manual:account-note-%');
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
UPDATE app.finance_transactions
SET source = 'manual'
WHERE source = 'copilot-money' AND external_id LIKE 'sheet:%';

UPDATE app.finance_transactions
SET source = 'manual'
WHERE source = 'balance-reconciliation' AND external_id LIKE 'manual:%';
-- +goose StatementEnd
