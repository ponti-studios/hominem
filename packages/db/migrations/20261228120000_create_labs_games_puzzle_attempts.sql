-- +goose Up
-- One attempts table for Newsboy's puzzle games (ponti-studios/newsboy migrations/0032_puzzle_attempts.sql).
-- The labs schema only exists in databases that already hold Newsboy's data.
-- +goose StatementBegin
DO $$
DECLARE
  newsboy_owner name;
BEGIN
  IF to_regclass('labs.articles') IS NULL THEN
    RETURN;
  END IF;

  CREATE TABLE "labs"."games_puzzle_attempts" (
    "id" serial PRIMARY KEY NOT NULL,
    "hominem_user_id" text NOT NULL,
    "game" text NOT NULL,
    "date_utc" date NOT NULL,
    "number" integer DEFAULT 1 NOT NULL,
    "mistakes" integer DEFAULT 0 NOT NULL,
    "started_at" timestamp,
    "solved_at" timestamp,
    "created_at" timestamp DEFAULT now() NOT NULL
  );
  CREATE UNIQUE INDEX "games_puzzle_attempts_user_game_date_number_idx"
    ON "labs"."games_puzzle_attempts" ("hominem_user_id", "game", "date_utc", "number");

  -- The Newsboy that's live until its next deploy still writes Hot Type to the old table,
  -- so mirror those writes. Goes away when the old table is dropped.
  CREATE FUNCTION "labs"."games_mirror_scramble_attempt"() RETURNS trigger
  LANGUAGE plpgsql AS $mirror$
  BEGIN
    INSERT INTO "labs"."games_puzzle_attempts" AS shared
      ("hominem_user_id", "game", "date_utc", "number", "mistakes", "solved_at", "created_at")
    VALUES
      (NEW."hominem_user_id", 'scramble', NEW."date_utc", NEW."number", NEW."misses", NEW."solved_at", NEW."created_at")
    ON CONFLICT ("hominem_user_id", "game", "date_utc", "number") DO UPDATE
      SET "mistakes" = EXCLUDED."mistakes", "solved_at" = EXCLUDED."solved_at"
      WHERE shared."solved_at" IS NULL;
    RETURN NEW;
  END
  $mirror$;
  CREATE TRIGGER "games_mirror_scramble_attempt"
    AFTER INSERT OR UPDATE ON "labs"."games_scramble_attempts"
    FOR EACH ROW EXECUTE FUNCTION "labs"."games_mirror_scramble_attempt"();

  -- Bring the solves already there across.
  INSERT INTO "labs"."games_puzzle_attempts"
    ("hominem_user_id", "game", "date_utc", "number", "mistakes", "solved_at", "created_at")
  SELECT "hominem_user_id", 'scramble', "date_utc", "number", "misses", "solved_at", "created_at"
  FROM "labs"."games_scramble_attempts"
  ON CONFLICT DO NOTHING;

  -- Same owner as the rest of Newsboy's tables, so its role can use this one.
  SELECT tableowner INTO newsboy_owner
  FROM pg_tables WHERE schemaname = 'labs' AND tablename = 'articles';
  EXECUTE format('ALTER TABLE labs.games_puzzle_attempts OWNER TO %I', newsboy_owner);
  EXECUTE format('ALTER FUNCTION labs.games_mirror_scramble_attempt() OWNER TO %I', newsboy_owner);

  -- Newsboy's release check looks for this hash before it deploys.
  INSERT INTO "labs"."__drizzle_migrations" ("hash", "created_at")
  VALUES ('19d06bca3d66e80cf70ff7801b50a6051911b5d3876826e5cc27b465bffe283b', 1798450619519);
END $$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
  IF to_regclass('labs.games_puzzle_attempts') IS NULL THEN
    RETURN;
  END IF;
  DROP TRIGGER IF EXISTS "games_mirror_scramble_attempt" ON "labs"."games_scramble_attempts";
  DROP FUNCTION IF EXISTS "labs"."games_mirror_scramble_attempt"();
  DROP TABLE "labs"."games_puzzle_attempts";
  DELETE FROM "labs"."__drizzle_migrations"
  WHERE "hash" = '19d06bca3d66e80cf70ff7801b50a6051911b5d3876826e5cc27b465bffe283b';
END $$;
-- +goose StatementEnd
