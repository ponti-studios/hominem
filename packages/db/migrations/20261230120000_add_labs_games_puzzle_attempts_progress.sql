-- +goose Up
-- A half-finished Hot Type or Punchline board, so another device can pick it up
-- (ponti-studios/newsboy migrations/0034_puzzle_progress.sql).
-- The labs schema only exists in databases that already hold Newsboy's data.
-- +goose StatementBegin
DO $$
BEGIN
  IF to_regclass('labs.games_puzzle_attempts') IS NULL THEN
    RETURN;
  END IF;

  ALTER TABLE "labs"."games_puzzle_attempts" ADD COLUMN IF NOT EXISTS "progress" jsonb;

  -- Newsboy's release check looks for this hash before it deploys.
  INSERT INTO "labs"."__drizzle_migrations" ("hash", "created_at")
  SELECT 'ec9376b5a60da485c76f2c2c35f309eb8ab09216635418b37e2fc7102e8df4cc', 1798622212954
  WHERE NOT EXISTS (SELECT 1 FROM "labs"."__drizzle_migrations" WHERE "hash" = 'ec9376b5a60da485c76f2c2c35f309eb8ab09216635418b37e2fc7102e8df4cc');
END $$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
  IF to_regclass('labs.games_puzzle_attempts') IS NULL THEN
    RETURN;
  END IF;
  ALTER TABLE "labs"."games_puzzle_attempts" DROP COLUMN IF EXISTS "progress";
  DELETE FROM "labs"."__drizzle_migrations" WHERE "hash" = 'ec9376b5a60da485c76f2c2c35f309eb8ab09216635418b37e2fc7102e8df4cc';
END $$;
-- +goose StatementEnd
