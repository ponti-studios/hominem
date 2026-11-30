-- +goose Up
-- +goose StatementBegin
-- "manual" isn't a source: finance rows come from Plaid, Starling or a Copilot import. Rows the
-- sheet import labelled "manual" are Copilot data. Hand-entered balance and note rows are
-- reconciliation adjustments. Any other "manual" row is left alone until it can be flagged for review.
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
-- Also reverts sheet-keyed Copilot rows imported after the Up ran; they were "manual" before it.
UPDATE app.finance_transactions
SET source = 'manual'
WHERE source = 'copilot-money' AND external_id LIKE 'sheet:%';

UPDATE app.finance_transactions
SET source = 'manual'
WHERE source = 'balance-reconciliation' AND external_id LIKE 'manual:%';
-- +goose StatementEnd
