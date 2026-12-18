-- +goose Up
-- +goose StatementBegin

CREATE TABLE app.credential_allowed_emails (
  email text PRIMARY KEY CHECK (email = lower(email)),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE app.credential_blocks (
  user_id text PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
  blocked_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE app.provider_credentials (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  device_id text NOT NULL CHECK (length(device_id) BETWEEN 8 AND 128),
  key_hash text NOT NULL UNIQUE,
  period text NOT NULL CHECK (period ~ '^[0-9]{4}-[0-9]{2}$'),
  limit_usd numeric(10, 4) NOT NULL CHECK (limit_usd > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  disabled_at timestamptz
);

CREATE UNIQUE INDEX provider_credentials_live_device_idx
  ON app.provider_credentials (user_id, device_id)
  WHERE revoked_at IS NULL;

CREATE INDEX provider_credentials_user_period_idx
  ON app.provider_credentials (user_id, period);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE IF EXISTS app.provider_credentials;
DROP TABLE IF EXISTS app.credential_blocks;
DROP TABLE IF EXISTS app.credential_allowed_emails;
-- +goose StatementEnd
