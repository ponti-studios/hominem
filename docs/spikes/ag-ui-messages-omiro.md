# Spike: AG-UI messages in the Omiro mobile app

Source: https://docs.ag-ui.com/concepts/messages (read via summary, not verbatim).
Scope: research and a mapping only. No app code changed, nothing run on device.

## TL;DR

- AG-UI's message model lines up well with what we already have. The big gaps are
  `activity` and `reasoning` as separate messages, and tool args as a JSON string.
- Cheapest useful move: a mobile-only adapter that maps our `ChatMessageSnapshot` and
  generation stream into AG-UI-shaped messages. We keep the server protocol as is.
- Swapping the server's wire format to AG-UI events is a much bigger change across
  `packages/chat`, the API, and web. Not worth it unless we want other AG-UI clients.
- `@ag-ui/core` is at 1.0.5 on npm, with `@ag-ui/client` 1.0.5 depending on `rxjs`
  and `fast-json-patch`. Not yet checked whether it runs in Hermes. Check before adopting.

## AG-UI message model (what the page says)

Base fields on every message: `id` (required), `role` (required), optional `content`,
`name`, `encryptedContent`, `metadata`.

| role         | notes                                                                 |
| ------------ | --------------------------------------------------------------------- |
| `user`       | `content: string \| ContentPart[]` (text, image, audio, video, doc)     |
| `assistant`  | optional `content`, optional `toolCalls[]`                            |
| `system`     | `content` string                                                      |
| `tool`       | `content` (result), `toolCallId`, optional `error`                    |
| `developer`  | internal, debugging                                                   |
| `activity`   | `activityType` (e.g. PLAN, SEARCH), structured `content`; frontend-only |
| `reasoning`  | visible summary or `encryptedValue`; kept separate from assistant     |

Tool calls are OpenAI-style: `{ id, type: "function", function: { name, arguments } }`,
where `arguments` is a JSON string.

Streaming events: `TEXT_MESSAGE_START/CONTENT/END`, `TOOL_CALL_START/ARGS/END`,
`REASONING_MESSAGE_*`, `ACTIVITY_SNAPSHOT/DELTA`, and `MESSAGES_SNAPSHOT` for re-sync.

Not read yet: the events page (`REASONING_*`, `ACTIVITY_*`, state events) and the
metadata page.

## What we have today

- `packages/chat/src/generation-schemas.ts`
  - `chatMessageSnapshotSchema`: `id, chatId, userId, role: system|user|assistant|tool,
    content, files[], toolCalls[], reasoning: string|null, parentMessageId, createdAt, updatedAt`.
  - Tool call record: `{ toolName, type: 'tool-call', toolCallId, args: object,
    confirmationStatus?, executionStatus?, preview? }`.
  - Stream envelope with `generation.*`, `tool.requested|completed|failed`,
    `confirmation.*`, plus deltas `text-delta` and `reasoning-delta` (`{ text }`).
- `apps/omiro/services/chat/use-chat-messages.ts`: maps RPC messages to `ChatMessageItem`.
  `tool` role rows are dropped here, so tool results never show as messages.
- `apps/omiro/services/chat/live-turn-store.ts` + `chat-rows.ts`: a hand-rolled overlay
  that builds the streaming bubble from deltas and merges it with the persisted list.

## Mapping

| AG-UI                          | Ours today                                                                 | Gap / note |
| ------------------------------ | -------------------------------------------------------------------------- | ---------- |
| `user` + `ContentPart[]`       | `user`, `content` + `files[]` (image/audio)                                | Easy: image file -> `ImagePart` with `UrlSource`. |
| `assistant` `toolCalls`        | `toolCalls[]` records                                                      | `args` object vs `arguments` string: `JSON.stringify`. `toolName`/`toolCallId` map 1:1. |
| `tool` + `toolCallId`          | No `tool` row shown; result lives on the tool-call record's `executionStatus` | We'd need to surface results to emit a true `tool` message. |
| `system`                       | `system`                                                                   | 1:1. |
| `reasoning` (separate message) | `reasoning` string inline on assistant                                     | Split in the adapter, or keep inline. Decide per UI need. |
| `activity`                     | Nothing                                                                    | New concept. Good fit for plan/search progress UI, frontend-only. |
| `developer`                    | Nothing                                                                    | Skip. |
| `encryptedContent`             | Nothing                                                                    | Skip until ZDR matters. |
| `TEXT_MESSAGE_START`           | First `text-delta` of a generation (or `generation.phase_changed` to running) | Need to confirm our deltas carry a message id. Envelope not checked. |
| `TEXT_MESSAGE_CONTENT`         | `text-delta` `{ text }`                                                    | 1:1 on content, the `delta` string. |
| `TEXT_MESSAGE_END`             | `generation.committed`                                                     | 1:1 conceptually. |
| `TOOL_CALL_START`              | `tool.requested`                                                           | 1:1. |
| `TOOL_CALL_ARGS`              | None: args arrive whole on the tool-call record                            | We don't stream args. Could add later. |
| `TOOL_CALL_END`                | `tool.completed` / `tool.failed`                                            | 1:1. |
| `REASONING_MESSAGE_*`          | `reasoning-delta`                                                          | Close match. |
| `MESSAGES_SNAPSHOT`            | `useChatMessages` refetch                                                  | Same idea. Our overlay is effectively a hand-rolled reducer for this. |

## Options

1. **Mobile adapter (recommended to try first).** Add `toAgUiMessages(snapshots)` and an
   AG-UI-shaped reducer for the live turn, all inside `apps/omiro/services/chat`. Replace
   the parts of `live-turn-store` that assemble text, not the store as a whole. Low risk,
   reversible, testable with the existing `chat-tool-call.helpers` and
   `chat-message-reasoning` tests.
2. **Server emits AG-UI events.** Map in `packages/chat` and have the SSE speak AG-UI.
   Clean standard, but touches the API, the generation state machine, and web. High cost.
3. **Type-only reference.** Borrow the AG-UI names for our types without the npm
   dependency. Cheapest, but gives up the reducer.

## Open questions

- Does `@ag-ui/core` (zod-based, I believe) and `@ag-ui/client` (rxjs) run in Hermes
  without polyfill pain? Needs a quick test in the app before we commit to it.
- Do our `text-delta` envelopes carry a stable message id? Needed for `TEXT_MESSAGE_*`.
- Do we want `activity` messages? A concrete UI need (plan or search progress) would
  justify it. Without one it's speculative.
- Should tool results appear as `tool` messages in the transcript, or stay on the call card?

## Suggested next steps

1. Read the AG-UI events page (`REASONING_*`, `ACTIVITY_*`, state) for the exact shapes.
2. Spike the `@ag-ui/core` import in Omiro (one Vitest + an Expo `export:embed`) to see
   whether it bundles and parses under Hermes.
3. Write `toAgUiMessages` with tests against the existing chat fixtures.
4. Decide on `activity` once there's a real UI case for it.
