# Task creation from chat

Chat no longer extracts tasks from the conversation. There is no
"Create tasks" transform, no `POST /api/tasks/extract`, and no review
overlay: mining a free-form transcript for commitments is not how the
models should work, so the whole extract → review → batch-create flow
was removed.

## Remaining creation paths

- `POST /api/tasks/command` — one typed sentence on web or in Omiro
  becomes creates,
  edits, completions, reopens, finds or deletes (`runTaskCommand` in
  `services/api/src/application/task-command.service.ts`, rate-limit bucket
  `ai-task-command`). It replaced the web "New task" dialog and Omiro's
  add-only task composer. It is a single
  structured model call, not a tool loop; AI usage is recorded under
  `task_extract` with `metadata.kind: 'task_command'`. Creates and edits apply
  at once and come back with undo steps; deletes are only proposed, and the
  client runs them after the person confirms. If more than one task fits, it
  asks which. If the model is unavailable, web offers to add the sentence as a
  plain task. The model sees at most 150 open and 50 completed tasks (on a task
  screen: that task and its sub-tasks). The model is pinned in
  the service to the one the `task-command` eval suite measures.
- `POST /api/tasks/steps` — runs delete, restore, complete and update steps in
  one transaction and returns the steps that reverse them (Undo, and confirmed
  deletes).
- `POST /api/tasks/voice` — structured tasks from a spoken quick-capture
  (`extractVoiceTasks` in
  `services/api/src/application/task-extraction.service.ts`), with its own
  rate-limit bucket (`ai-task-voice`). Unlike the removed chat flow, the
  speaker already intends each item as a task; the model only structures,
  prioritizes, and dates them.
- `POST /api/tasks/batch` — persists caller-built `{ groups, tasks }`
  via `persistExtractedTasks`
  (`services/api/src/application/tasks.service.ts`).
- `POST /api/tasks` — direct single-task creation with the full scheduling
  field set (`dueAt`, `schedulingWindowStartAt`, `scheduledStartAt`,
  `participants`, ...) and an explicit `parentTaskId`/`artifactType`.
- `POST /api/tasks/parse` — server time-block parsing retained as a supported
  surface for web task management, older Omiro builds, and Omiro's
  natural-language Time input
  (`extractTimeBlock` in
  `services/api/src/application/time-block-extraction.service.ts`, routed by
  `services/api/src/rpc/routes/tasks.parse.ts`); unrelated to task creation.

## Current limitations

`task_list` is an application-level distinction, not a separate relational
family: a "list" is just a task row (`artifactType: 'task_list'`) with child
tasks pointing at it via `parentTaskId` on the shared `app.tasks` table. There
is no dedicated `task_lists` table, explicit ordering, or list-editing
workflow.
