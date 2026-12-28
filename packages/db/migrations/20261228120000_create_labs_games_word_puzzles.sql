-- +goose Up
-- One puzzle table and one attempts table for Newsboy's word games
-- (ponti-studios/newsboy migrations/0032_word_puzzles.sql).
-- The labs schema only exists in databases that already hold Newsboy's data.
-- +goose StatementBegin
DO $$
DECLARE
  newsboy_owner name;
BEGIN
  IF to_regclass('labs.articles') IS NULL THEN
    RETURN;
  END IF;

  CREATE TABLE "labs"."games_word_puzzles" (
    "id" serial PRIMARY KEY NOT NULL,
    "game" text NOT NULL,
    "date_utc" date NOT NULL,
    "number" integer DEFAULT 1 NOT NULL,
    "content" jsonb,
    "model" text,
    "cost_usd" double precision,
    "created_at" timestamp DEFAULT now() NOT NULL
  );
  CREATE UNIQUE INDEX "games_word_puzzles_game_date_number_idx"
    ON "labs"."games_word_puzzles" ("game", "date_utc", "number");

  CREATE TABLE "labs"."games_puzzle_attempts" (
    "id" serial PRIMARY KEY NOT NULL,
    "user_id" text NOT NULL,
    "puzzle_id" integer NOT NULL 
      CONSTRAINT "games_puzzle_attempts_puzzle_id_games_word_puzzles_id_fk"
      REFERENCES "labs"."games_word_puzzles" ("id") ON DELETE restrict,
    "mistakes" integer DEFAULT 0 NOT NULL,
    "started_at" timestamp,
    "solved_at" timestamp,
    "created_at" timestamp DEFAULT now() NOT NULL
  );
  CREATE UNIQUE INDEX "games_puzzle_attempts_user_puzzle_idx"
    ON "labs"."games_puzzle_attempts" ("user_id", "puzzle_id");

  -- The Newsboy that's live until its next deploy still writes Hot Type to the old tables,
  -- so mirror those writes. All of this goes when the old tables are dropped.
  CREATE FUNCTION "labs"."games_mirror_scramble_puzzle"() RETURNS trigger
  LANGUAGE plpgsql AS $mirror$
  BEGIN
    INSERT INTO "labs"."games_word_puzzles" AS shared
      ("game", "date_utc", "number", "content", "model", "cost_usd", "created_at")
    VALUES ('scramble', NEW."date_utc", NEW."number",
      jsonb_build_object('clue', NEW."clue", 'finalAnswer', NEW."final_answer", 'words', NEW."words",
        'source', jsonb_build_object('title', NEW."source_title", 'url', NEW."source_url")),
      NEW."model", NEW."cost_usd", NEW."created_at")
    ON CONFLICT ("game", "date_utc", "number") DO UPDATE
      SET "content" = EXCLUDED."content", "model" = EXCLUDED."model", "cost_usd" = EXCLUDED."cost_usd"
      WHERE shared."model" IS NULL;
    RETURN NEW;
  END
  $mirror$;
  CREATE TRIGGER "games_mirror_scramble_puzzle"
    AFTER INSERT OR UPDATE ON "labs"."games_scramble_puzzles"
    FOR EACH ROW EXECUTE FUNCTION "labs"."games_mirror_scramble_puzzle"();

  CREATE FUNCTION "labs"."games_mirror_scramble_attempt"() RETURNS trigger
  LANGUAGE plpgsql AS $mirror$
  BEGIN
    INSERT INTO "labs"."games_word_puzzles" ("game", "date_utc", "number")
    VALUES ('scramble', NEW."date_utc", NEW."number")
    ON CONFLICT DO NOTHING;
    INSERT INTO "labs"."games_puzzle_attempts" AS shared
      ("user_id", "puzzle_id", "mistakes", "solved_at", "created_at")
    SELECT NEW."hominem_user_id", p."id", NEW."misses", NEW."solved_at", NEW."created_at"
    FROM "labs"."games_word_puzzles" p
    WHERE p."game" = 'scramble' AND p."date_utc" = NEW."date_utc" AND p."number" = NEW."number"
    ON CONFLICT ("user_id", "puzzle_id") DO UPDATE
      SET "mistakes" = EXCLUDED."mistakes", "solved_at" = EXCLUDED."solved_at"
      WHERE shared."solved_at" IS NULL;
    RETURN NEW;
  END
  $mirror$;
  CREATE TRIGGER "games_mirror_scramble_attempt"
    AFTER INSERT OR UPDATE ON "labs"."games_scramble_attempts"
    FOR EACH ROW EXECUTE FUNCTION "labs"."games_mirror_scramble_attempt"();

  -- Bring across what's already there.
  INSERT INTO "labs"."games_word_puzzles" ("game", "date_utc", "number", "content", "model", "cost_usd", "created_at")
  SELECT 'scramble', "date_utc", "number",
    jsonb_build_object('clue', "clue", 'finalAnswer', "final_answer", 'words', "words",
      'source', jsonb_build_object('title', "source_title", 'url', "source_url")),
    "model", "cost_usd", "created_at"
  FROM "labs"."games_scramble_puzzles"
  ON CONFLICT DO NOTHING;

  -- Solves of a backup nobody saved still need a puzzle to hang off.
  INSERT INTO "labs"."games_word_puzzles" ("game", "date_utc", "number")
  SELECT 'scramble', "date_utc", "number" FROM "labs"."games_scramble_attempts"
  ON CONFLICT DO NOTHING;

  INSERT INTO "labs"."games_puzzle_attempts" ("user_id", "puzzle_id", "mistakes", "solved_at", "created_at")
  SELECT a."hominem_user_id", p."id", a."misses", a."solved_at", a."created_at"
  FROM "labs"."games_scramble_attempts" a
  JOIN "labs"."games_word_puzzles" p
    ON p."game" = 'scramble' AND p."date_utc" = a."date_utc" AND p."number" = a."number"
  ON CONFLICT DO NOTHING;

  -- Same owner as the rest of Newsboy's tables, so its role can use these.
  SELECT tableowner INTO newsboy_owner
  FROM pg_tables WHERE schemaname = 'labs' AND tablename = 'articles';
  EXECUTE format('ALTER TABLE labs.games_word_puzzles OWNER TO %I', newsboy_owner);
  EXECUTE format('ALTER TABLE labs.games_puzzle_attempts OWNER TO %I', newsboy_owner);
  EXECUTE format('ALTER FUNCTION labs.games_mirror_scramble_puzzle() OWNER TO %I', newsboy_owner);
  EXECUTE format('ALTER FUNCTION labs.games_mirror_scramble_attempt() OWNER TO %I', newsboy_owner);

  -- Newsboy's release check looks for this hash before it deploys.
  INSERT INTO "labs"."__drizzle_migrations" ("hash", "created_at")
  VALUES ('6c010a5ee43f94785ffb6b85ce7bd398616ad92781694e5b21cb1600a6831593', 1798452125922);
END $$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
  IF to_regclass('labs.games_word_puzzles') IS NULL THEN
    RETURN;
  END IF;
  DROP TRIGGER IF EXISTS "games_mirror_scramble_puzzle" ON "labs"."games_scramble_puzzles";
  DROP TRIGGER IF EXISTS "games_mirror_scramble_attempt" ON "labs"."games_scramble_attempts";
  DROP FUNCTION IF EXISTS "labs"."games_mirror_scramble_puzzle"();
  DROP FUNCTION IF EXISTS "labs"."games_mirror_scramble_attempt"();
  DROP TABLE "labs"."games_puzzle_attempts";
  DROP TABLE "labs"."games_word_puzzles";
  DELETE FROM "labs"."__drizzle_migrations"
  WHERE "hash" = '6c010a5ee43f94785ffb6b85ce7bd398616ad92781694e5b21cb1600a6831593';
END $$;
-- +goose StatementEnd
