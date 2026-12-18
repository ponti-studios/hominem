-- +goose Up
-- +goose StatementBegin
ALTER TABLE app.chat_generation_runs
  DROP CONSTRAINT app_chat_generation_runs_status_check,
  ADD CONSTRAINT app_chat_generation_runs_status_check
    CHECK (status IN (
      'preparing', 'running', 'cancel_requested', 'awaiting_confirmation',
      'saving', 'committed', 'cancelled', 'failed'
    ));
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
ALTER TABLE app.chat_generation_runs
  DROP CONSTRAINT app_chat_generation_runs_status_check,
  ADD CONSTRAINT app_chat_generation_runs_status_check
    CHECK (status IN (
      'preparing', 'queued', 'running', 'cancel_requested', 'awaiting_confirmation',
      'saving', 'committed', 'cancelled', 'failed'
    ));
-- +goose StatementEnd
