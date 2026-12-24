-- +goose Up
-- +goose StatementBegin
CREATE TABLE app.capture_proposals (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  owner_userId text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  proposal jsonb NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'saved')),
  result jsonb,
  createdAt timestamptz NOT NULL DEFAULT now(),
  savedAt timestamptz
);
-- +goose StatementEnd

CREATE INDEX IF NOT EXISTS capture_proposals_owner_created_idx
  ON app.capture_proposals (owner_userId, createdAt DESC);

-- +goose Down
-- +goose StatementBegin
DROP TABLE IF EXISTS app.capture_proposals CASCADE;
-- +goose StatementEnd
