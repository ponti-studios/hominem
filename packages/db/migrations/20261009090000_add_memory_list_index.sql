-- +goose Up
-- +goose StatementBegin

CREATE INDEX IF NOT EXISTS app_notes_owner_kind_created_idx
  ON app.notes (owner_userid, kind, createdat DESC, id DESC);

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin

DROP INDEX IF EXISTS app.app_notes_owner_kind_created_idx;

-- +goose StatementEnd
