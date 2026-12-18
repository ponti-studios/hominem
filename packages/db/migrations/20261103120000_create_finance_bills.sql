-- +goose Up
-- +goose StatementBegin
CREATE TABLE app.finance_bills (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  provider_name text CHECK (provider_name IS NULL OR length(btrim(provider_name)) > 0),
  kind text NOT NULL CHECK (
    kind IN ('electricity', 'heating', 'water', 'broadband', 'council_tax', 'insurance', 'rent', 'other')
  ),
  account_number text,
  payment_method text NOT NULL CHECK (
    payment_method IN ('direct_debit', 'pay_as_you_go', 'card', 'manual', 'other')
  ),
  amount_model text NOT NULL CHECK (amount_model IN ('fixed', 'variable', 'top_up')),
  expected_amount_cents integer CHECK (expected_amount_cents IS NULL OR expected_amount_cents >= 0),
  currency_code text NOT NULL CHECK (currency_code ~ '^[A-Z]{3}$'),
  cadence text CHECK (
    cadence IS NULL OR cadence IN ('weekly', 'monthly', 'quarterly', 'annual', 'one_off')
  ),
  due_day integer CHECK (due_day IS NULL OR due_day BETWEEN 1 AND 31),
  due_date date,
  anchor_date date,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'closed')),
  type text NOT NULL DEFAULT 'confirmed' CHECK (type IN ('suggested', 'confirmed', 'cancelled')),
  is_dismissed boolean NOT NULL DEFAULT false,
  last_dismissed_at timestamptz,
  merchant_match text[] NOT NULL DEFAULT '{}',
  stale_after_hours integer NOT NULL DEFAULT 48 CHECK (stale_after_hours > 0),
  payg_warn_days integer NOT NULL DEFAULT 7 CHECK (payg_warn_days > 0),
  notes text,
  account_id uuid REFERENCES app.finance_accounts(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT finance_bills_schedule_check CHECK (
    cadence IS NULL
    OR (cadence = 'one_off' AND due_date IS NOT NULL)
    OR (cadence = 'monthly' AND due_day IS NOT NULL)
    OR (cadence IN ('weekly', 'quarterly', 'annual') AND due_day IS NOT NULL)
  )
);

CREATE INDEX idx_finance_bills_user ON app.finance_bills(user_id);
CREATE INDEX idx_finance_bills_user_created ON app.finance_bills(user_id, created_at);
CREATE INDEX idx_finance_bills_merchant_match ON app.finance_bills USING gin(merchant_match);

CREATE TRIGGER set_updated_at_finance_bills
  BEFORE UPDATE ON app.finance_bills
  FOR EACH ROW EXECUTE FUNCTION set_updated_at_snake();

ALTER TABLE app.finance_bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.finance_bills FORCE ROW LEVEL SECURITY;
CREATE POLICY finance_bills_owner_policy ON app.finance_bills
  FOR ALL
  USING (auth.is_service_role() OR user_id = auth.current_user_id())
  WITH CHECK (auth.is_service_role() OR user_id = auth.current_user_id());

CREATE TABLE app.finance_bill_balance_entries (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  bill_id uuid NOT NULL REFERENCES app.finance_bills(id) ON DELETE CASCADE,
  checked_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  balance_cents integer NOT NULL,
  meter_reading_kwh numeric(14,3),
  supply_status text NOT NULL CHECK (supply_status IN ('connected', 'disconnected', 'unknown')),
  source text NOT NULL CHECK (source IN ('agent_portal', 'user_report', 'meter_photo')),
  note text
);

CREATE INDEX idx_finance_bill_balance_entries_bill_checked
  ON app.finance_bill_balance_entries(bill_id, checked_at DESC);

ALTER TABLE app.finance_bill_balance_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.finance_bill_balance_entries FORCE ROW LEVEL SECURITY;
CREATE POLICY finance_bill_balance_entries_owner_policy ON app.finance_bill_balance_entries
  FOR ALL
  USING (auth.is_service_role() OR user_id = auth.current_user_id())
  WITH CHECK (auth.is_service_role() OR user_id = auth.current_user_id());
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE IF EXISTS app.finance_bill_balance_entries;
DROP TABLE IF EXISTS app.finance_bills;
-- +goose StatementEnd
