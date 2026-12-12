-- Pinned chats and notes. A pin lives in its own table, not on chats and notes:
-- a note's updatedat trigger would count a pin as an edit and reshuffle the recents.
-- Each pin points at exactly one chat or one note and goes away with it.

-- +goose Up
-- +goose StatementBegin
CREATE TABLE IF NOT EXISTS app.inbox_pins (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  owner_userId text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  chat_id uuid REFERENCES app.chats(id) ON DELETE CASCADE,
  note_id uuid REFERENCES app.notes(id) ON DELETE CASCADE,
  pinned_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT inbox_pins_one_target CHECK ((chat_id IS NULL) <> (note_id IS NULL))
);
-- +goose StatementEnd

CREATE UNIQUE INDEX IF NOT EXISTS inbox_pins_chat_idx
  ON app.inbox_pins (owner_userId, chat_id)
  WHERE chat_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS inbox_pins_note_idx
  ON app.inbox_pins (owner_userId, note_id)
  WHERE note_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS inbox_pins_owner_idx
  ON app.inbox_pins (owner_userId, pinned_at DESC);

-- +goose Down
DROP TABLE IF EXISTS app.inbox_pins;
