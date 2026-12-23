-- +goose Up
-- The cards a reply carries (a list of transactions, and later others), as the server built them.
ALTER TABLE app.chat_messages ADD COLUMN IF NOT EXISTS blocks jsonb;

-- +goose Down
ALTER TABLE app.chat_messages DROP COLUMN IF EXISTS blocks;
