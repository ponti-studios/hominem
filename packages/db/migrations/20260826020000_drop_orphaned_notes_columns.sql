-- +goose Up
-- +goose StatementBegin
ALTER TABLE app.notes
  DROP COLUMN IF EXISTS current_version_id,
  DROP COLUMN IF EXISTS is_locked;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
ALTER TABLE app.notes
  ADD COLUMN IF NOT EXISTS current_version_id uuid,
  ADD COLUMN IF NOT EXISTS is_locked boolean NOT NULL DEFAULT false;
-- +goose StatementEnd
