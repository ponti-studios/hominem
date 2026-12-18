-- +goose Up
-- +goose StatementBegin

DROP TABLE IF EXISTS app.career_import_jobs;

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin

SELECT 1;

-- +goose StatementEnd
