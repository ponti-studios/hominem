# Commit Message Contract

Every commit in the hominem monorepo follows Conventional Commits. For the full spec and edge
cases, defer to `engineering-workflows/references/kernel-git-commit/WORKFLOW.md`. This reference
covers hominem scopes and repo-specific rules.

## Scopes

Use a lowercase hominem domain scope matching the resource/package/feature the change is about —
not a fixed enum. `git log --oneline -20` shows current practice (e.g. `api`, `career`, `omiro`,
`db`, `auth`, `workflows`, `test-db`, `deps`, `chat`, `collections`, `inbox`, `git-hooks`, `dev`,
`deploy`, `build`, `env`, `utils`). Reuse an existing scope before inventing one.

## Repo rules

- **Commit only after validation** (`pnpm run check`, or the targeted checks in the validation
  reference).
- Commit related work together; don't bundle unrelated changes.
- Breaking changes MUST have a `BREAKING CHANGE:` footer.
- Never use generic messages like `update`, `fix`, or `wip`.

## Workflow

1. Run `git status` and `git diff` to understand exactly what changed.
2. Stage intended files (never `git add -A` unless everything is intentionally included).
3. Read `git diff --cached` and draft the message from it.
4. Commit with a conventional subject, e.g. `feat(api): add finance MCP tools...`. Add a body when
   the reason isn't obvious from the subject, and any required trailer (e.g. `Co-Authored-By`).
5. Do not push unless the user asked.
