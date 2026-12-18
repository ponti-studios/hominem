-- +goose Up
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
