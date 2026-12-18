-- +goose Up
-- +goose StatementBegin

ALTER TABLE app.career_applications
  ADD COLUMN IF NOT EXISTS external_id text,
  ADD COLUMN IF NOT EXISTS posting_text text,
  ADD COLUMN IF NOT EXISTS posted_at date,
  ADD COLUMN IF NOT EXISTS salary_min integer,
  ADD COLUMN IF NOT EXISTS salary_max integer,
  ADD COLUMN IF NOT EXISTS salary_currency text;

CREATE INDEX IF NOT EXISTS idx_career_apps_owner_posting
  ON app.career_applications (owner_userid)
  WHERE job_posting_url IS NOT NULL OR external_id IS NOT NULL;

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin

DROP INDEX IF EXISTS app.idx_career_apps_owner_posting;
ALTER TABLE app.career_applications
  DROP COLUMN IF EXISTS salary_currency,
  DROP COLUMN IF EXISTS salary_max,
  DROP COLUMN IF EXISTS salary_min,
  DROP COLUMN IF EXISTS posted_at,
  DROP COLUMN IF EXISTS posting_text,
  DROP COLUMN IF EXISTS external_id;

-- +goose StatementEnd
