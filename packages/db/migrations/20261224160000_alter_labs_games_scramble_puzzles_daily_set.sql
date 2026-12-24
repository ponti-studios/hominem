-- +goose Up
-- Newsboy serves 20 Hot Types a day, with the story kept on the row
-- (ponti-studios/newsboy migrations/0030_scramble_daily_set.sql).
-- The labs schema only exists in databases that already hold Newsboy's data.
-- +goose StatementBegin
DO $$
BEGIN
  IF to_regclass('labs.games_scramble_puzzles') IS NULL THEN
    RETURN;
  END IF;

  ALTER TABLE "labs"."games_scramble_puzzles" DROP CONSTRAINT "games_scramble_puzzles_article_id_articles_id_fk";
  DROP INDEX "labs"."games_scramble_puzzles_date_idx";
  ALTER TABLE "labs"."games_scramble_puzzles" ADD COLUMN "number" integer NOT NULL;
  ALTER TABLE "labs"."games_scramble_puzzles" ADD COLUMN "source_url" text NOT NULL;
  ALTER TABLE "labs"."games_scramble_puzzles" ADD COLUMN "source_title" text NOT NULL;
  CREATE UNIQUE INDEX "games_scramble_puzzles_date_number_idx" ON "labs"."games_scramble_puzzles" USING btree ("date_utc","number");
  ALTER TABLE "labs"."games_scramble_puzzles" DROP COLUMN "article_id";

  -- Newsboy's release check looks for this hash before it deploys.
  INSERT INTO "labs"."__drizzle_migrations" ("hash", "created_at")
  VALUES ('dff6ddf210391c4924ceba21fecf8ff67f7bbbff3dc4699d3b6880bd87e6eedf', 1798128360226);
END $$;
-- +goose StatementEnd

-- +goose Down
-- The old table has no room for a set, and each row needs an article it no
-- longer has, so going back means emptying it first.
-- +goose StatementBegin
DO $$
BEGIN
  IF to_regclass('labs.games_scramble_puzzles') IS NULL THEN
    RETURN;
  END IF;

  DELETE FROM "labs"."games_scramble_puzzles";
  DROP INDEX "labs"."games_scramble_puzzles_date_number_idx";
  ALTER TABLE "labs"."games_scramble_puzzles"
    DROP COLUMN "number",
    DROP COLUMN "source_url",
    DROP COLUMN "source_title",
    ADD COLUMN "article_id" integer NOT NULL;
  ALTER TABLE "labs"."games_scramble_puzzles"
    ADD CONSTRAINT "games_scramble_puzzles_article_id_articles_id_fk"
    FOREIGN KEY ("article_id") REFERENCES "labs"."articles"("id")
    ON DELETE restrict ON UPDATE no action;
  CREATE UNIQUE INDEX "games_scramble_puzzles_date_idx"
    ON "labs"."games_scramble_puzzles" ("date_utc");

  DELETE FROM "labs"."__drizzle_migrations"
  WHERE "hash" = 'dff6ddf210391c4924ceba21fecf8ff67f7bbbff3dc4699d3b6880bd87e6eedf';
END $$;
-- +goose StatementEnd
