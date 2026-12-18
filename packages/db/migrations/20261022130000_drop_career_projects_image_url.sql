-- +goose Up
-- +goose StatementBegin

ALTER TABLE app.career_projects
  DROP COLUMN IF EXISTS image_url;

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin

ALTER TABLE app.career_projects
  ADD COLUMN IF NOT EXISTS image_url text;

-- +goose StatementEnd
