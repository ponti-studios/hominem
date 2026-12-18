-- +goose Up
-- +goose StatementBegin
ALTER TABLE app.career_skills
  ADD COLUMN worklog_entry_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD CONSTRAINT career_skills_worklog_entry_ids_check
    CHECK (jsonb_typeof(worklog_entry_ids) = 'array');

CREATE INDEX idx_career_skills_worklog_entry_ids
  ON app.career_skills USING gin (worklog_entry_ids);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP INDEX IF EXISTS app.idx_career_skills_worklog_entry_ids;
ALTER TABLE app.career_skills DROP COLUMN IF EXISTS worklog_entry_ids;
-- +goose StatementEnd
