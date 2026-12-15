-- HealthKit sync: samples carry a stable external id so re-syncing the same
-- sample updates it instead of duplicating it. Weight lands in
-- app.health_observations, workouts in app.health_activities.

-- +goose Up
-- +goose StatementBegin
ALTER TABLE app.health_observations ADD COLUMN IF NOT EXISTS external_id text;
ALTER TABLE app.health_activities ADD COLUMN IF NOT EXISTS external_id text;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE UNIQUE INDEX IF NOT EXISTS uq_app_health_observations_external
  ON app.health_observations(owner_userId, source, external_id)
  WHERE external_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_app_health_activities_external
  ON app.health_activities(owner_userId, source, external_id)
  WHERE external_id IS NOT NULL;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP INDEX IF EXISTS app.uq_app_health_activities_external;
DROP INDEX IF EXISTS app.uq_app_health_observations_external;
ALTER TABLE app.health_activities DROP COLUMN IF EXISTS external_id;
ALTER TABLE app.health_observations DROP COLUMN IF EXISTS external_id;
-- +goose StatementEnd
