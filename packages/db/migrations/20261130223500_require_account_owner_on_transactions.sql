-- +goose Up
-- A transaction's account must belong to the transaction's user. Production held no row that
-- broke this when it was written.
CREATE UNIQUE INDEX IF NOT EXISTS app_finance_accounts_id_user_id_key
  ON app.finance_accounts (id, user_id);

ALTER TABLE app.finance_transactions
  DROP CONSTRAINT IF EXISTS finance_transactions_account_owner_fkey;
ALTER TABLE app.finance_transactions
  ADD CONSTRAINT finance_transactions_account_owner_fkey
  FOREIGN KEY (account_id, user_id)
  REFERENCES app.finance_accounts (id, user_id)
  ON DELETE CASCADE;

-- The constraint above covers everything this one did.
ALTER TABLE app.finance_transactions
  DROP CONSTRAINT IF EXISTS finance_transactions_account_id_fkey;

-- +goose Down
ALTER TABLE app.finance_transactions
  DROP CONSTRAINT IF EXISTS finance_transactions_account_id_fkey;
ALTER TABLE app.finance_transactions
  ADD CONSTRAINT finance_transactions_account_id_fkey
  FOREIGN KEY (account_id)
  REFERENCES app.finance_accounts (id)
  ON DELETE CASCADE;

ALTER TABLE app.finance_transactions
  DROP CONSTRAINT IF EXISTS finance_transactions_account_owner_fkey;
DROP INDEX IF EXISTS app.app_finance_accounts_id_user_id_key;
