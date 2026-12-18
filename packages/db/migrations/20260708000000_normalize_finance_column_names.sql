-- +goose Up

DROP TRIGGER IF EXISTS app_finance_accounts_set_updated_at ON app.finance_accounts;
DROP TRIGGER IF EXISTS app_finance_transactions_set_updated_at ON app.finance_transactions;
DROP TRIGGER IF EXISTS app_plaid_items_set_updated_at ON app.plaid_items;
DROP TRIGGER IF EXISTS app_finance_institutions_set_updated_at ON app.finance_institutions;

DROP POLICY IF EXISTS app_finance_accounts_owner_policy ON app.finance_accounts;
DROP POLICY IF EXISTS app_finance_transactions_owner_policy ON app.finance_transactions;
DROP POLICY IF EXISTS app_plaid_items_owner_policy ON app.plaid_items;

ALTER TABLE app.finance_accounts
  DROP CONSTRAINT IF EXISTS app_finance_accounts_provider_account_id_not_blank;
ALTER TABLE app.plaid_items
  DROP CONSTRAINT IF EXISTS app_plaid_items_access_token_not_blank;

DROP INDEX IF EXISTS app.app_finance_accounts_owner_provider_account_key;


ALTER TABLE app.finance_accounts RENAME COLUMN owner_userid TO user_id;
ALTER TABLE app.finance_accounts RENAME COLUMN accountid TO plaid_account_id;
ALTER TABLE app.finance_accounts RENAME COLUMN createdat TO created_at;
ALTER TABLE app.finance_accounts RENAME COLUMN updatedat TO updated_at;

ALTER TABLE app.finance_transactions RENAME COLUMN owner_userid TO user_id;
ALTER TABLE app.finance_transactions RENAME COLUMN createdat TO created_at;
ALTER TABLE app.finance_transactions RENAME COLUMN updatedat TO updated_at;

ALTER TABLE app.plaid_items RENAME COLUMN owner_userid TO user_id;
ALTER TABLE app.plaid_items RENAME COLUMN accesstoken TO access_token;
ALTER TABLE app.plaid_items RENAME COLUMN createdat TO created_at;
ALTER TABLE app.plaid_items RENAME COLUMN updatedat TO updated_at;

ALTER TABLE app.finance_institutions RENAME COLUMN createdat TO created_at;
ALTER TABLE app.finance_institutions RENAME COLUMN updatedat TO updated_at;

ALTER TABLE app.finance_accounts
  ADD CONSTRAINT app_finance_accounts_provider_account_id_not_blank CHECK (
    plaid_account_id IS NULL OR length(btrim(plaid_account_id)) > 0
  );
ALTER TABLE app.plaid_items
  ADD CONSTRAINT app_plaid_items_access_token_not_blank CHECK (
    access_token IS NULL OR length(btrim(access_token)) > 0
  );

CREATE UNIQUE INDEX app_finance_accounts_owner_provider_account_key
  ON app.finance_accounts (user_id, provider, plaid_account_id)
  WHERE provider IS NOT NULL AND plaid_account_id IS NOT NULL;

-- +goose StatementBegin
CREATE OR REPLACE FUNCTION public.set_updated_at_snake()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
-- +goose StatementEnd

CREATE TRIGGER app_finance_accounts_set_updated_at
  BEFORE UPDATE ON app.finance_accounts
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at_snake();

CREATE TRIGGER app_finance_transactions_set_updated_at
  BEFORE UPDATE ON app.finance_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at_snake();

CREATE TRIGGER app_plaid_items_set_updated_at
  BEFORE UPDATE ON app.plaid_items
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at_snake();

CREATE TRIGGER app_finance_institutions_set_updated_at
  BEFORE UPDATE ON app.finance_institutions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at_snake();

CREATE POLICY app_finance_accounts_owner_policy ON app.finance_accounts
  FOR ALL
  USING (
    auth.is_service_role()
    OR user_id = auth.current_user_id()
  )
  WITH CHECK (
    auth.is_service_role()
    OR user_id = auth.current_user_id()
  );

CREATE POLICY app_finance_transactions_owner_policy ON app.finance_transactions
  FOR ALL
  USING (
    auth.is_service_role()
    OR user_id = auth.current_user_id()
  )
  WITH CHECK (
    auth.is_service_role()
    OR user_id = auth.current_user_id()
  );

CREATE POLICY app_plaid_items_owner_policy ON app.plaid_items
  FOR ALL
  USING (
    auth.is_service_role()
    OR user_id = auth.current_user_id()
  )
  WITH CHECK (
    auth.is_service_role()
    OR user_id = auth.current_user_id()
  );

-- +goose Down
DROP POLICY IF EXISTS app_finance_accounts_owner_policy ON app.finance_accounts;
DROP POLICY IF EXISTS app_finance_transactions_owner_policy ON app.finance_transactions;
DROP POLICY IF EXISTS app_plaid_items_owner_policy ON app.plaid_items;

DROP TRIGGER IF EXISTS app_finance_accounts_set_updated_at ON app.finance_accounts;
DROP TRIGGER IF EXISTS app_finance_transactions_set_updated_at ON app.finance_transactions;
DROP TRIGGER IF EXISTS app_plaid_items_set_updated_at ON app.plaid_items;
DROP TRIGGER IF EXISTS app_finance_institutions_set_updated_at ON app.finance_institutions;

DROP FUNCTION IF EXISTS public.set_updated_at_snake();

DROP INDEX IF EXISTS app.app_finance_accounts_owner_provider_account_key;

ALTER TABLE app.finance_accounts
  DROP CONSTRAINT IF EXISTS app_finance_accounts_provider_account_id_not_blank;
ALTER TABLE app.plaid_items
  DROP CONSTRAINT IF EXISTS app_plaid_items_access_token_not_blank;

ALTER TABLE app.finance_institutions RENAME COLUMN updated_at TO updatedat;
ALTER TABLE app.finance_institutions RENAME COLUMN created_at TO createdat;

ALTER TABLE app.plaid_items RENAME COLUMN updated_at TO updatedat;
ALTER TABLE app.plaid_items RENAME COLUMN created_at TO createdat;
ALTER TABLE app.plaid_items RENAME COLUMN access_token TO accesstoken;
ALTER TABLE app.plaid_items RENAME COLUMN user_id TO owner_userid;

ALTER TABLE app.finance_transactions RENAME COLUMN updated_at TO updatedat;
ALTER TABLE app.finance_transactions RENAME COLUMN created_at TO createdat;
ALTER TABLE app.finance_transactions RENAME COLUMN user_id TO owner_userid;

ALTER TABLE app.finance_accounts RENAME COLUMN updated_at TO updatedat;
ALTER TABLE app.finance_accounts RENAME COLUMN created_at TO createdat;
ALTER TABLE app.finance_accounts RENAME COLUMN plaid_account_id TO accountid;
ALTER TABLE app.finance_accounts RENAME COLUMN user_id TO owner_userid;

ALTER TABLE app.finance_accounts
  ADD CONSTRAINT app_finance_accounts_provider_account_id_not_blank CHECK (
    accountid IS NULL OR length(btrim(accountid)) > 0
  );
ALTER TABLE app.plaid_items
  ADD CONSTRAINT app_plaid_items_access_token_not_blank CHECK (
    accesstoken IS NULL OR length(btrim(accesstoken)) > 0
  );

CREATE UNIQUE INDEX app_finance_accounts_owner_provider_account_key
  ON app.finance_accounts (owner_userid, provider, accountid)
  WHERE provider IS NOT NULL AND accountid IS NOT NULL;

CREATE TRIGGER app_finance_accounts_set_updated_at
  BEFORE UPDATE ON app.finance_accounts
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER app_finance_transactions_set_updated_at
  BEFORE UPDATE ON app.finance_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER app_plaid_items_set_updated_at
  BEFORE UPDATE ON app.plaid_items
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER app_finance_institutions_set_updated_at
  BEFORE UPDATE ON app.finance_institutions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE POLICY app_finance_accounts_owner_policy ON app.finance_accounts
  FOR ALL
  USING (
    auth.is_service_role()
    OR owner_userid = auth.current_user_id()
  )
  WITH CHECK (
    auth.is_service_role()
    OR owner_userid = auth.current_user_id()
  );

CREATE POLICY app_finance_transactions_owner_policy ON app.finance_transactions
  FOR ALL
  USING (
    auth.is_service_role()
    OR owner_userid = auth.current_user_id()
  )
  WITH CHECK (
    auth.is_service_role()
    OR owner_userid = auth.current_user_id()
  );

CREATE POLICY app_plaid_items_owner_policy ON app.plaid_items
  FOR ALL
  USING (
    auth.is_service_role()
    OR owner_userid = auth.current_user_id()
  )
  WITH CHECK (
    auth.is_service_role()
    OR owner_userid = auth.current_user_id()
  );
