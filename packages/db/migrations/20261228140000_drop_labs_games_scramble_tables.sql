-- +goose Up
-- Drop Newsboy's retired Hot Type tables and their mirror triggers
-- (ponti-studios/newsboy migrations/0033_drop_scramble_tables.sql).
-- The labs schema only exists in databases that already hold Newsboy's data.
-- +goose StatementBegin
DO $$
BEGIN
  IF to_regclass('labs.games_scramble_puzzles') IS NULL THEN
    RETURN;
  END IF;

  LOCK TABLE "labs"."games_scramble_puzzles", "labs"."games_scramble_attempts" IN ACCESS EXCLUSIVE MODE;

  -- One last sweep, in case anything was written after the first copy.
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

  -- Don't drop anything that didn't make it across.
  IF EXISTS (
    SELECT 1 FROM "labs"."games_scramble_puzzles" o
    WHERE NOT EXISTS (
      SELECT 1 FROM "labs"."games_word_puzzles" p
      WHERE p."game" = 'scramble' AND p."date_utc" = o."date_utc" AND p."number" = o."number")
  ) OR EXISTS (
    SELECT 1 FROM "labs"."games_scramble_attempts" o
    WHERE NOT EXISTS (
      SELECT 1 FROM "labs"."games_puzzle_attempts" a
      JOIN "labs"."games_word_puzzles" p ON p."id" = a."puzzle_id"
      WHERE p."game" = 'scramble' AND p."date_utc" = o."date_utc" AND p."number" = o."number"
        AND a."user_id" = o."hominem_user_id"
        AND (o."solved_at" IS NULL OR a."solved_at" IS NOT NULL))
  ) THEN
    RAISE EXCEPTION 'Old Hot Type rows are missing from the new tables; not dropping.';
  END IF;

  DROP TABLE "labs"."games_scramble_attempts";
  DROP TABLE "labs"."games_scramble_puzzles";
  DROP FUNCTION IF EXISTS "labs"."games_mirror_scramble_attempt"();
  DROP FUNCTION IF EXISTS "labs"."games_mirror_scramble_puzzle"();

  -- Newsboy's release check looks for this hash before it deploys.
  INSERT INTO "labs"."__drizzle_migrations" ("hash", "created_at")
  VALUES ('74954395867040fcc8724ef315ff6e42ec09fd4b1d5cd935d82ff7cb3de1fe8e', 1798455856712);
END $$;
-- +goose StatementEnd

-- +goose Down
-- Rebuilds the old tables from the new ones, without the triggers.
-- +goose StatementBegin
DO $$
DECLARE
  newsboy_owner name;
BEGIN
  IF to_regclass('labs.games_word_puzzles') IS NULL
    OR to_regclass('labs.games_scramble_puzzles') IS NOT NULL THEN
    RETURN;
  END IF;

  CREATE TABLE "labs"."games_scramble_puzzles" (
    "id" serial PRIMARY KEY NOT NULL,
    "date_utc" date NOT NULL,
    "clue" text NOT NULL,
    "final_answer" text NOT NULL,
    "words" jsonb NOT NULL,
    "model" text NOT NULL,
    "cost_usd" double precision,
    "created_at" timestamp DEFAULT now() NOT NULL,
    "number" integer NOT NULL,
    "source_url" text NOT NULL,
    "source_title" text NOT NULL
  );
  CREATE UNIQUE INDEX "games_scramble_puzzles_date_number_idx"
    ON "labs"."games_scramble_puzzles" ("date_utc", "number");
  CREATE TABLE "labs"."games_scramble_attempts" (
    "id" serial PRIMARY KEY NOT NULL,
    "hominem_user_id" text NOT NULL,
    "date_utc" date NOT NULL,
    "number" integer NOT NULL,
    "misses" integer DEFAULT 0 NOT NULL,
    "solved_at" timestamp,
    "created_at" timestamp DEFAULT now() NOT NULL
  );
  CREATE UNIQUE INDEX "games_scramble_attempts_user_date_number_idx"
    ON "labs"."games_scramble_attempts" ("hominem_user_id", "date_utc", "number");

  INSERT INTO "labs"."games_scramble_puzzles"
    ("date_utc", "number", "clue", "final_answer", "words", "source_url", "source_title", "model", "cost_usd", "created_at")
  SELECT "date_utc", "number", "content"->>'clue', "content"->>'finalAnswer', "content"->'words',
    "content"->'source'->>'url', "content"->'source'->>'title', "model", "cost_usd", "created_at"
  FROM "labs"."games_word_puzzles"
  WHERE "game" = 'scramble' AND "model" IS NOT NULL;
  INSERT INTO "labs"."games_scramble_attempts"
    ("hominem_user_id", "date_utc", "number", "misses", "solved_at", "created_at")
  SELECT a."user_id", p."date_utc", p."number", a."mistakes", a."solved_at", a."created_at"
  FROM "labs"."games_puzzle_attempts" a
  JOIN "labs"."games_word_puzzles" p ON p."id" = a."puzzle_id"
  WHERE p."game" = 'scramble';

  SELECT tableowner INTO newsboy_owner
  FROM pg_tables WHERE schemaname = 'labs' AND tablename = 'articles';
  EXECUTE format('ALTER TABLE labs.games_scramble_puzzles OWNER TO %I', newsboy_owner);
  EXECUTE format('ALTER TABLE labs.games_scramble_attempts OWNER TO %I', newsboy_owner);

  DELETE FROM "labs"."__drizzle_migrations"
  WHERE "hash" = '74954395867040fcc8724ef315ff6e42ec09fd4b1d5cd935d82ff7cb3de1fe8e';
END $$;
-- +goose StatementEnd
