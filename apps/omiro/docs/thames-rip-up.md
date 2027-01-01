# Thames rip-up (2027-01-01)

Thames checkout deleted after migrating everything with a surviving purpose
into Hominem/Omiro. Gap analysis covered 167 items: 50 already in Omiro
(Dec-2026 PON-564 parity work: `thames-core` → `watch/OmiroWatchCore`, watch
app + `modules/watch-bridge`, waveform orb, chat export, memory helpers,
Lucide icons), 86 retired (deleted on-phone `ConversationModel` monolith,
per-user OpenRouter key/$10 budget path, shape codegen, Thames-brand/third
surface), 31 marked migrate.

## Migrated and integrated (typecheck + oxlint clean)

- `services/chat/speech-catalog.ts`, `voice-gender.ts`, `speech-voice.ts` —
  pure TTS catalog/voice logic, rewired to MMKV `saved-value`.
- `services/storage/saved-value.ts` — Thames `createSavedValue` re-backed
  from RNFS files to MMKV (async-compatible API).
- `services/voice/cue-settings.ts`, `services/watch/watch-orb-settings.ts`,
  `hooks/use-web-search-setting.ts` — settings over `saved-value`.
- `services/chat/outbox/offline-queue.ts` — `isStale()` 24h warn-before-send.

## Migrated and staged (`thames-migrated/`, wiring documented there)

- Memory river UI (`ui/memory/*`) and VoicePicker/SpeechPackRows
  (`ui/sheets/*`): bound to retired native bridges; need server-facts source
  and omiro theme ports.
- Swift: `Diagnostics` (subset), `HeadsetSupport`, `TalkIntent`/`FileRequest`,
  Asia `SpeechPackBridge` part, `WatchDiagnostics`, `ThamesComplication`,
  `ThamesControls`. Each maps to its future Expo module/plugin home in
  `thames-migrated/README.md`.
- Knip ignores added for staged + not-yet-imported files; remove per-file as
  each wires in.

## Docs and scripts

- `docs/`: device-deployment, product-principles, on-device-transcription,
  memory-river PRD, voice-turns (reply-length + transcription-failure),
  thames-migration-inventory, thames-core-split, design/brand rescue.
- `scripts/`: deploy-device (adapted to Expo prebuild workspace, not yet run),
  device-log, derived-data, check-swift + SwiftLint/Periphery configs
  (baselines need a first `--update`).

## Elsewhere

- Ponte (`Thames/mac/`) → `toolbox/apps/ponte` (standalone macOS app; its
  `../ThamesCore` dep is broken, noted there). Not an Omiro surface.

## Thames checkout

Deleted 2027-01-01. `github.com/ponti-studios/Thames` HEAD (`1a6b3df`) remains
the recoverable committed tree; uncommitted working-tree edits to retired
surfaces (App.tsx, billing imports, metro/jest config) were discarded per the
rip-up decision. No `.env` values were migrated.

## Verification (2027-01-01, second pass)

- Simulator: worktree dependencies installed (`pnpm install --frozen-lockfile`),
  `tests/scripts/sim.sh` built the dev client (**BUILD SUCCEEDED**), installed
  on the `Omiro` simulator, and the app launched serving the worktree bundle
  via Metro (real chat UI rendered under agent-device). Note: sandboxed shells
  cannot reach CoreSimulator/Metro ports — sim commands need escalated shell.
  A dev-only `ROUTE_NAMES_CHANGED` expo-router warning appears on launch
  (pre-existing, unrelated to this migration).
- Tests: 18 new tests in `tests/services/storage/saved-value.test.ts`,
  `tests/services/chat/speech-voice.test.ts`,
  `tests/services/chat/migrated-settings.test.ts`, and
  `tests/services/outbox/offline-queue.test.ts` — all pass; oxlint clean;
  `tsc` clean for all migrated files.
- Bench: `bench/speech-voice.bench.ts` (median of 25) — `parseVoice` x84
  0.042ms, `groupVoices` x84 0.045ms, catalog lookups 0.001ms. The migrated
  helpers are not a perf problem. One real bug found and fixed in
  `saved-value`: `read()` re-parsed JSON+zod on every call, which violates
  `useSyncExternalStore`'s stable-snapshot contract for object settings
  (fresh object identity per render). Now cached by raw string (median get
  0.007ms uncached-simulated → ~0ms cached, and identity-stable).
  Existing benches re-run for baseline: generation-checkpoint storage cost
  per streamed reply grows ~linearly (250 deltas: 2 writes, 7.9ms persisted
  vs 6.4ms bare; 4000 deltas: 80.9ms vs 71.7ms) — no migrated-code involvement.
