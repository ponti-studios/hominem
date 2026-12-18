
-- +goose Up
-- +goose StatementBegin
DROP TABLE IF EXISTS app.social_links;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
CREATE TABLE app.social_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  portfolio_id uuid NOT NULL REFERENCES app.portfolios(id) ON DELETE CASCADE,
  github text,
  linkedin text,
  twitter text,
  website text,
  createdat timestamptz NOT NULL DEFAULT now(),
  updatedat timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE app.social_links
  ADD CONSTRAINT app_social_links_portfolio_id_key UNIQUE (portfolio_id);

CREATE INDEX app_social_links_portfolio_id_idx ON app.social_links (portfolio_id);

ALTER TABLE app.social_links ENABLE ROW LEVEL SECURITY;

CREATE POLICY app_social_links_select_policy ON app.social_links
  FOR SELECT
  USING (auth.can_read_portfolio(portfolio_id));

CREATE POLICY app_social_links_owner_write_policy ON app.social_links
  FOR ALL
  USING (auth.is_portfolio_owner(portfolio_id))
  WITH CHECK (auth.is_portfolio_owner(portfolio_id));
-- +goose StatementEnd
