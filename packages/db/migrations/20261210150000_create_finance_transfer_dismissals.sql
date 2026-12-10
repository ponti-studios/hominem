-- +goose Up
-- +goose StatementBegin

-- A person said "no, that wasn't me moving money" about two transactions, so we never ask again.
-- The pair is stored with the lower id first, so it matches whichever way round it's looked up.
CREATE TABLE IF NOT EXISTS app.finance_transfer_dismissals (
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  first_transaction_id uuid NOT NULL REFERENCES app.finance_transactions(id) ON DELETE CASCADE,
  second_transaction_id uuid NOT NULL REFERENCES app.finance_transactions(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (first_transaction_id, second_transaction_id),
  CHECK (first_transaction_id < second_transaction_id)
);

CREATE INDEX IF NOT EXISTS finance_transfer_dismissals_user_idx
  ON app.finance_transfer_dismissals (user_id);
CREATE INDEX IF NOT EXISTS finance_transfer_dismissals_second_idx
  ON app.finance_transfer_dismissals (second_transaction_id);

ALTER TABLE app.finance_transfer_dismissals ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.finance_transfer_dismissals FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS finance_transfer_dismissals_owner ON app.finance_transfer_dismissals;
CREATE POLICY finance_transfer_dismissals_owner ON app.finance_transfer_dismissals
  FOR ALL USING (auth.is_service_role() OR user_id = auth.current_user_id())
  WITH CHECK (auth.is_service_role() OR user_id = auth.current_user_id());

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE IF EXISTS app.finance_transfer_dismissals;
-- +goose StatementEnd
