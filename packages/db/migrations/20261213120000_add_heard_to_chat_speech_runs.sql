-- +goose Up
-- A spoken reply is made while the model writes, but only the phone knows whether it was heard.
-- These columns record what was generated against what was heard, so audio nobody listened to can
-- be measured and cut down later. `not_tracked` is every run made before this (and on-demand
-- speech); `pending` is live audio still waiting for the phone's report.
ALTER TABLE app.chat_speech_runs
  ADD COLUMN IF NOT EXISTS heard_status text NOT NULL DEFAULT 'not_tracked',
  ADD COLUMN IF NOT EXISTS generated_clip_count integer,
  ADD COLUMN IF NOT EXISTS heard_clip_count integer,
  ADD COLUMN IF NOT EXISTS unheard_reason text,
  ADD COLUMN IF NOT EXISTS audio_stored boolean NOT NULL DEFAULT false;

-- +goose StatementBegin
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'app_chat_speech_runs_heard_status_check'
  ) THEN
    ALTER TABLE app.chat_speech_runs
      ADD CONSTRAINT app_chat_speech_runs_heard_status_check
        CHECK (heard_status IN ('not_tracked', 'pending', 'heard', 'partial', 'unheard', 'unreported')),
      ADD CONSTRAINT app_chat_speech_runs_clip_counts_check
        CHECK (
          (generated_clip_count IS NULL OR generated_clip_count >= 0)
          AND (heard_clip_count IS NULL OR heard_clip_count >= 0)
        );
  END IF;
END
$$;
-- +goose StatementEnd

-- Cutting down wasted audio starts with finding it: runs that generated speech nobody finished.
CREATE INDEX IF NOT EXISTS app_chat_speech_runs_unheard_idx
  ON app.chat_speech_runs (created_at DESC)
  WHERE heard_status IN ('partial', 'unheard', 'unreported');

-- +goose Down
DROP INDEX IF EXISTS app.app_chat_speech_runs_unheard_idx;
ALTER TABLE app.chat_speech_runs
  DROP CONSTRAINT IF EXISTS app_chat_speech_runs_clip_counts_check,
  DROP CONSTRAINT IF EXISTS app_chat_speech_runs_heard_status_check,
  DROP COLUMN IF EXISTS audio_stored,
  DROP COLUMN IF EXISTS unheard_reason,
  DROP COLUMN IF EXISTS heard_clip_count,
  DROP COLUMN IF EXISTS generated_clip_count,
  DROP COLUMN IF EXISTS heard_status;
