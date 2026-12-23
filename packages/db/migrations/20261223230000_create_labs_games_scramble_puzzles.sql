-- +goose Up
-- Newsboy's Word Scramble table (ponti-studios/newsboy migrations/0029_scramble_puzzles.sql).
-- The labs schema only exists in databases that already hold Newsboy's data.
-- +goose StatementBegin
DO $$
BEGIN
  IF to_regclass('labs.articles') IS NULL THEN
    RETURN;
  END IF;

  CREATE TABLE "labs"."games_scramble_puzzles" (
    "id" serial PRIMARY KEY NOT NULL,
    "date_utc" date NOT NULL,
    "clue" text NOT NULL,
    "final_answer" text NOT NULL,
    "words" jsonb NOT NULL,
    "article_id" integer NOT NULL,
    "model" text NOT NULL,
    "cost_usd" double precision,
    "created_at" timestamp DEFAULT now() NOT NULL
  );
  ALTER TABLE "labs"."games_scramble_puzzles"
    ADD CONSTRAINT "games_scramble_puzzles_article_id_articles_id_fk"
    FOREIGN KEY ("article_id") REFERENCES "labs"."articles"("id")
    ON DELETE restrict ON UPDATE no action;
  CREATE UNIQUE INDEX "games_scramble_puzzles_date_idx"
    ON "labs"."games_scramble_puzzles" ("date_utc");

  -- Same owner as the rest of Newsboy's tables, so its role can use this one.
  EXECUTE format(
    'ALTER TABLE labs.games_scramble_puzzles OWNER TO %I',
    (SELECT tableowner FROM pg_tables WHERE schemaname = 'labs' AND tablename = 'articles')
  );

  -- Newsboy's release check looks for this hash before it deploys.
  INSERT INTO "labs"."__drizzle_migrations" ("hash", "created_at")
  VALUES ('b2a9409b7e13453485c2bbd946d92cf69cfcc0ccee6eaab187a78010d112c031', 1798063774900);
END $$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$
BEGIN
  IF to_regclass('labs.games_scramble_puzzles') IS NULL THEN
    RETURN;
  END IF;
  DROP TABLE "labs"."games_scramble_puzzles";
  DELETE FROM "labs"."__drizzle_migrations"
  WHERE "hash" = 'b2a9409b7e13453485c2bbd946d92cf69cfcc0ccee6eaab187a78010d112c031';
END $$;
-- +goose StatementEnd
