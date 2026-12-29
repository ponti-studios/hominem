---
name: hominem-workflow
description: Hominem monorepo workflow. Pre-push validation with `pnpm run check` and failure triage, and the Conventional Commits contract with the repo's scope conventions. Load the relevant reference below and the Kernel Git Commit workflow for the full commit spec. For starting local dev or choosing a validation command day to day, use hominem-development instead.
---

# Hominem Workflow

Pick the reference for the task and follow it end-to-end.

| Task                                                    | Reference                  |
| ------------------------------------------------------- | -------------------------- |
| Pre-push validation (`pnpm run check`, filters, triage) | `references/validation.md` |
| Conventional Commits format + hominem scopes            | `references/commit.md`     |

- **Validate before commit.** The full suite gates pushing to main.
- **Follow Conventional Commits.** For generic format and edge cases, defer to
  `engineering-workflows/references/kernel-git-commit/WORKFLOW.md`.
- **Reuse the existing scope.** Take it from recent history
  (`git log --oneline -20`); add a new one only when none fits.
