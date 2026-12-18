-- +goose Up
-- +goose StatementBegin

ALTER TABLE app.files
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'ready';

ALTER TABLE app.files
  DROP CONSTRAINT IF EXISTS app_files_status_check;
ALTER TABLE app.files
  ADD CONSTRAINT app_files_status_check CHECK (status IN ('pending', 'ready'));

CREATE INDEX IF NOT EXISTS app_files_pending_createdat_idx
  ON app.files (createdat)
  WHERE status = 'pending';

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin

DROP INDEX IF EXISTS app.app_files_pending_createdat_idx;
ALTER TABLE app.files DROP CONSTRAINT IF EXISTS app_files_status_check;
ALTER TABLE app.files DROP COLUMN IF EXISTS status;

-- +goose StatementEnd
