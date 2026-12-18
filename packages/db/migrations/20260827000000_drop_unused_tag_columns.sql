-- +goose Up
-- +goose StatementBegin
ALTER TABLE app.tag_assignments
  DROP COLUMN IF EXISTS assignment_period;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
ALTER TABLE app.tag_assignments
  ADD COLUMN IF NOT EXISTS assignment_period tstzrange
    GENERATED ALWAYS AS (
      tstzrange(createdat, COALESCE(removed_at, 'infinity'::timestamptz), '[)')
    ) STORED;
-- +goose StatementEnd