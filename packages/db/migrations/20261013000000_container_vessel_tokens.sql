-- +goose Up
-- +goose StatementBegin

ALTER TABLE app.possession_containers
  ADD COLUMN IF NOT EXISTS vessel_tokens text[];

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin

ALTER TABLE app.possession_containers DROP COLUMN IF EXISTS vessel_tokens;

-- +goose StatementEnd
