# AG-UI messages in Omiro: spike write-up

Branch: `spike/ag-ui-core` (worktree at `/Users/charlesponti/Developer/hominem-ag-ui-spike`).
Status: uncommitted. Mapping module and tests are in. The streaming reply is wired onto the AG-UI text reducer; the transcript mapping is not read by any screen yet.
Earlier research: `docs/spikes/ag-ui-messages-omiro.md` (in the main checkout).

## Question

Can Omiro (Expo / Hermes) use the AG-UI message model, and what would it give us?

## What we found

- **AG-UI's message model fits our chat types.** Seven roles: `user`, `assistant`,
  `system`, `tool`, `developer`, `activity`, `reasoning`. Tool calls are OpenAI-style,
  with `arguments` as a JSON string. Our tool-call `args` is an object, so the mapping
  stringifies it.
- **Biggest gaps:** `reasoning` and `activity` are separate messages in AG-UI, and we
  have no `activity` concept. We also don't have `tool` result messages in the
  transcript; `toMessageOutput` drops them.
- **Recommended path:** a mobile-only adapter in `apps/omiro/services/chat`. The server
  protocol stays as it is.

## Runtime check: `@ag-ui/core` on the device

- `@ag-ui/core@1.0.5` pinned in `apps/omiro`. Schemas come from `@ag-ui/core/schemas`,
  not the root entry.
- Imported from the app root layout, bundled with `expo export:embed` (4303+ modules,
  bundle built fine), run in the dev client on iOS Simulator.
- Metro logged:
  `[ag-ui-spike] {"parsedCount":4,"eventSchemaKeys":31,"badRoleRejected":true,"eventType":"MESSAGES_SNAPSHOT"}`
- So the schemas load and parse in Hermes, and a bad role is rejected.
- The spike hook is reverted; the spike files are removed.

## The port (what's in the branch)

`apps/omiro/services/chat/ag-ui-messages.ts`, all pure:

- `toAgUiMessages(items)`
  - user: text, plus images as `ImagePart` with `UrlSource`, and audio as `AudioPart`.
  - assistant: content, plus `toolCalls` as `{ id, type: 'function', function: { name, arguments } }`.
  - system: content.
  - reasoning: emitted as its own message, id `<id>:reasoning`, ahead of the assistant message.
  - Streaming overlay rows (`isStreaming`) are skipped.
  - `tool` rows are not produced (the source type excludes them).
- `appendTextDelta(message, delta)`: pure delta append, the building block for a streaming reducer.
- `startAssistantMessage(id)`.

Tests: `apps/omiro/tests/services/chat/ag-ui-messages.test.ts`, 7 cases. One of them
checks every output message against `MessageSchema`.

Validation run in the worktree:

- `pnpm typecheck`: clean (after building the shared packages with `turbo run build`).
- `pnpm lint`: clean.
- `pnpm format:check`: clean.
- `pnpm test`: 117 files, 661 tests, all passing.

## Wired

- `services/chat/streaming-text-store.ts` now stores each live reply as an AG-UI assistant
  message, built with `startAssistantMessage` and `appendTextDelta`. The public API is unchanged,
  so the bubble and `chat-cache` callers are untouched. Covered by the existing store and chat tests.

## Not done

- The transcript mapping (`toAgUiMessages`) is not read by any screen. `useChatMessages`,
  `chat-rows`, and the list still use `ChatMessageItem` everywhere.
- Not checked on the device or in Maestro after the reducer change. AGENTS.md requires Maestro
  evidence for user-visible interactions, so this needs a run before a PR.
- Tool results as `tool` messages (needs the server's tool result data checked).
- `TEXT_MESSAGE_*` needs a message id on each `text-delta`. Not verified; the envelope is
  not confirmed.
- Streamed tool args (server change) and `activity` messages (needs a UI case).
- The AG-UI events page (`REASONING_*`, `ACTIVITY_*`, state) was read only by summary.

## Gotchas hit on the way

- `expo run:ios --device <udid>` fails on this Xcode with a Device Hub error. Build with
  `xcodebuild -workspace OmiroDev.xcworkspace -scheme OmiroDev -destination "platform=iOS Simulator,id=<udid>"`
  and install with `xcrun simctl install`.
- CocoaPods needs `LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8` or `pod install` crashes.
- A fresh worktree has no `ios/` directory and no package `build/` outputs, and it lacks the
  gitignored `apps/omiro/.env.development.local`. Metro fails on `EXPO_PUBLIC_API_BASE_URL`
  until that file is copied in.
- `sim-audit.py` exited 1 while listing one owned pool sim; I didn't find the cause.

## Sim and worktree

- Sim: leased `pool-iphone-17-pro-1` (`C813ED9D-26F2-4664-804A-E6BF7D40508F`) via
  `sim-acquire.sh`, released with `sim-release.sh` at the end (erased).
- Worktree: kept, on `spike/ag-ui-core`, with the uncommitted changes above.
- The main checkout is on `feature/omiro-one-screen`, not `main`.

## Next steps

1. Decide how the list reads the AG-UI transcript (a render-model switch, or a selector that maps back).
2. Run Maestro on the streaming reply path for the reducer change.
3. Verify `text-delta` message ids and the tool result data on the server.
4. Decide on tool-result `tool` messages and on `activity`.
5. Commit and open a PR once 1 and 2 are done.
