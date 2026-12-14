# AG-UI advanced features: what's worth it for Omiro

Sources: AG-UI docs for events, state, tools, interrupts, reasoning, serialization.
Three pages 404'd (activity, generative UI, human-in-the-loop), so anything about those is unverified.

## What we already have

AG-UI standardizes a lot of this, but Omiro is not starting from zero:

- **Approval gates.** `confirmation.required / approved / rejected`, plus `confirmationStatus`
  on tool calls. This is AG-UI's interrupt, with a different wire shape.
- **Durable resume.** `generation.checkpointed`, `lastDurableSequence`, retry events,
  `retryInput`, and `cancel_requested`.
- **Regenerate and edit.** Covers much of the branching idea (`parentRunId`).

So the AG-UI gain is mostly a standard contract plus a few capabilities we don't have yet.

## Capabilities we don't have

| Feature | What it does | Fit for Omiro |
| --- | --- | --- |
| **Shared state** (`STATE_SNAPSHOT`, `STATE_DELTA` as JSON Patch) | The agent and the app share one object; the agent can change it while the user watches | **High.** Lets the agent edit a note, task list, or draft live, with the user seeing each change. This is the big one. |
| **Structured interrupts** (`responseSchema`, `expiresAt`, `editedArgs`) | Approve, reject, or approve-with-edits, with expiry | **Medium.** Edit-before-approve is a real gap. Our approval is a bare yes/no. |
| **Activity messages** (`ACTIVITY_SNAPSHOT/DELTA`) | Live progress like PLAN or SEARCH, frontend-only | **Medium, but needs a UI first.** Nothing to render yet. Docs page 404'd, so verify the shape first. |
| **Streamed tool args** (`TOOL_CALL_ARGS`) | Shows arguments as they arrive | **Low–medium.** Polish for confirmation cards. Needs a server change. |
| **Subagent events** | Nested runs with their own state and outcomes | **Low for now.** Only useful with multi-agent flows. |
| **Encrypted reasoning** (`REASONING_ENCRYPTED_VALUE`) | Carries opaque reasoning across turns in ZDR setups | **Low.** Matters only if we move to zero-retention providers. |

## Gaps in the AG-UI spec we'd have to decide ourselves

- **Reconnect.** The docs say to resync with `MESSAGES_SNAPSHOT` or `STATE_SNAPSHOT` after an interruption,
  but give no cursor, offset, or replay mechanism. We already have `lastDurableSequence`, so keep ours.
- **Reasoning role.** The docs conflict: one example uses `role: "assistant"` on `REASONING_MESSAGE_START`,
  and the type says `"reasoning"`. Pick one and test it.
- **THINKING_*** is deprecated and goes away in 1.0.0. Use REASONING_* only.

## Recommended order

1. **Shared state for notes and tasks.** Start with one read-only view: the agent emits `STATE_SNAPSHOT`
   for a note draft, the app renders it. Next add `STATE_DELTA` so edits stream in. Conflicts: the user's
   local edits win until the agent's patch is confirmed; a failed patch triggers a fresh snapshot.
2. **Edit-before-approve.** Extend `confirmation.*` with `responseSchema` and `editedArgs` (full replacement,
   not a merge, per the spec). Add `expiresAt` so stale approvals fail cleanly with a visible state.
3. **Activity messages**, once there's a concrete progress UI to drive.
4. Streamed tool args and reasoning changes only after the first three.

## Open questions

- What note or task state would the agent edit? We need a real case before building the sync layer.
- Who wins a conflict between a user's keystroke and an agent patch? That's a product call, not a protocol one.
- Do we verify the activity shape from the source repo rather than the docs, since the docs page is missing?
