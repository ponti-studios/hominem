-- +goose Up
-- Newsboy's Hot Type attempts (ponti-studios/newsboy migrations/0031_scramble_attempts.sql).
-- The labs schema only exists in databases that already hold Newsboy's data.
-- +goose StatementBegin
DO $$
BEGIN
  IF to_regclass('labs.articles') IS NULL THEN
    RETURN;
  END IF;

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

  -- Same owner as the rest of Newsboy's tables, so its role can use this one.
  EXECUTE format(
    'ALTER TABLE labs.games_scramble_attempts OWNER TO %I',
    (SELECT tableowner FROM pg_tables WHERE schemaname = 'labs' AND tablename = 'articles')
  );

  -- Newsboy's release check looks for this hash before it deploys.
  INSERT INTO "labs"."__drizzle_migrations" ("hash", "created_at")
  VALUES ('c733a61151f228960c82365221dd6cb27e84f9d59777650e12a738da0aca6103', 1798286637083);
END $$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
  IF to_regclass('labs.games_scramble_attempts') IS NULL THEN
    RETURN;
  END IF;
  DROP TABLE "labs"."games_scramble_attempts";
  DELETE FROM "labs"."__drizzle_migrations"
  WHERE "hash" = 'c733a61151f228960c82365221dd6cb27e84f9d59777650e12a738da0aca6103';
END $$;
-- +goose StatementEnd
