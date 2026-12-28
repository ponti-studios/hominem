-- +goose Up
-- Newsboy's Punchline attempts (ponti-studios/newsboy migrations/0032_punchline_attempts.sql).
-- The labs schema only exists in databases that already hold Newsboy's data.
-- +goose StatementBegin
DO $$
BEGIN
  IF to_regclass('labs.articles') IS NULL THEN
    RETURN;
  END IF;

  CREATE TABLE "labs"."games_punchline_attempts" (
    "id" serial PRIMARY KEY NOT NULL,
    "hominem_user_id" text NOT NULL,
    "date_utc" date NOT NULL,
    "changes" integer DEFAULT 0 NOT NULL,
    "started_at" timestamp,
    "solved_at" timestamp,
    "created_at" timestamp DEFAULT now() NOT NULL
  );
  CREATE UNIQUE INDEX "games_punchline_attempts_user_date_idx"
    ON "labs"."games_punchline_attempts" ("hominem_user_id", "date_utc");

  -- Same owner as the rest of Newsboy's tables, so its role can use this one.
  EXECUTE format(
    'ALTER TABLE labs.games_punchline_attempts OWNER TO %I',
    (SELECT tableowner FROM pg_tables WHERE schemaname = 'labs' AND tablename = 'articles')
  );

  -- Newsboy's release check looks for this hash before it deploys.
  INSERT INTO "labs"."__drizzle_migrations" ("hash", "created_at")
  VALUES ('7036783af741f163913cbd7f52e8362381f78cd329635cf7815c0b5ab4158b60', 1798447663379);
END $$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
  IF to_regclass('labs.games_punchline_attempts') IS NULL THEN
    RETURN;
  END IF;
  DROP TABLE "labs"."games_punchline_attempts";
  DELETE FROM "labs"."__drizzle_migrations"
  WHERE "hash" = '7036783af741f163913cbd7f52e8362381f78cd329635cf7815c0b5ab4158b60';
END $$;
-- +goose StatementEnd
