-- +goose Up
-- +goose StatementBegin
ALTER TABLE app.tags
  DROP COLUMN IF EXISTS description,
  DROP COLUMN IF EXISTS icon,
  DROP COLUMN IF EXISTS created_by_userid;

ALTER TABLE app.tag_assignments
  DROP COLUMN IF EXISTS assigned_by_userid,
  DROP COLUMN IF EXISTS confidence;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
ALTER TABLE app.tags
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS icon text,
  ADD COLUMN IF NOT EXISTS created_by_userid text REFERENCES "user"(id) ON DELETE SET NULL;

ALTER TABLE app.tag_assignments
  ADD COLUMN IF NOT EXISTS assigned_by_userid text REFERENCES "user"(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS confidence numeric(4,3);

CREATE INDEX IF NOT EXISTS app_tag_assignments_assigned_by_userid_idx
  ON app.tag_assignments (assigned_by_userid)
  WHERE assigned_by_userid IS NOT NULL;

ALTER TABLE app.tag_assignments
  ADD CONSTRAINT app_tag_assignments_confidence_range_check CHECK (
    confidence IS NULL OR (confidence >= 0 AND confidence <= 1)
  );
-- +goose StatementEnd