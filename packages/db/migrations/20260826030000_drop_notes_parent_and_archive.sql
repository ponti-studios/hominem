-- +goose Up
-- +goose StatementBegin
DROP INDEX IF EXISTS app.app_notes_parent_note_id_idx;
ALTER TABLE app.notes
  DROP COLUMN IF EXISTS parent_note_id;

DROP INDEX IF EXISTS app.app_notes_archived_at_idx;
ALTER TABLE app.notes
  DROP COLUMN IF EXISTS archived_at;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
ALTER TABLE app.notes
  ADD COLUMN IF NOT EXISTS parent_note_id uuid REFERENCES app.notes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;

CREATE INDEX IF NOT EXISTS app_notes_parent_note_id_idx
  ON app.notes (parent_note_id);

CREATE INDEX IF NOT EXISTS app_notes_archived_at_idx
  ON app.notes (owner_userId, archived_at)
  WHERE archived_at IS NOT NULL;
-- +goose StatementEnd
