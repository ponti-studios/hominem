-- +goose Up
-- +goose StatementBegin
ALTER TABLE app.chats DROP COLUMN IF EXISTS metadata;
ALTER TABLE app.chat_messages DROP COLUMN IF EXISTS metadata;

DROP INDEX IF EXISTS app.app_chats_note_id_idx;
ALTER TABLE app.chats DROP COLUMN IF EXISTS note_id;

ALTER TABLE app.chats DROP CONSTRAINT IF EXISTS app_chats_source_not_blank;
ALTER TABLE app.chats DROP COLUMN IF EXISTS source;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
ALTER TABLE app.chats
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS note_id uuid REFERENCES app.notes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS source text;

ALTER TABLE app.chats
  ADD CONSTRAINT app_chats_source_not_blank CHECK (source IS NULL OR length(btrim(source)) > 0);

CREATE INDEX IF NOT EXISTS app_chats_note_id_idx
  ON app.chats (note_id);

ALTER TABLE app.chat_messages
  ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;
-- +goose StatementEnd
