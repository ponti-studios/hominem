---
title: Omiro architecture
summary: Routes, state, data boundaries, native modules, build configuration, and release shape of the Omiro app.
type: architecture
status: active
owner: charlesponti
tags: [omiro, architecture, expo, ios, watch]
related:
  - ./README.md
  - ./features.md
  - ./migration.md
updated: 2026-12-18
---

# Architecture

Omiro is an Expo Router app for iOS with a thin Watch companion. React Native/TypeScript owns the product surfaces, state, and navigation; shared Hominem packages own the API contract and chat transport; local Expo/Swift modules wrap Apple frameworks that cannot live in JavaScript.

## Layers

```text
apps/omiro/app/                 Expo Router routes (auth, protected shell, sheets)
apps/omiro/components/          Screens and reusable UI (chat, composer, notes, tasks, time, health, settings, voice)
apps/omiro/hooks/               Screen/editor/recorder hooks
apps/omiro/services/            API access, chat, notes, tasks, health, storage, sync, watch, AI glue
apps/omiro/modules/             Local Expo native modules (Swift -> JS)
apps/omiro/plugins/             Expo config plugins for prebuild
apps/omiro/watch/OmiroWatch/    watchOS SwiftUI app, bundled into the iOS target by prebuild
apps/omiro/ios/                 Generated, gitignored Xcode project and Pods

packages/rpc, packages/chat,    Shared API types, chat client, voice events, UI helpers
packages/storage, packages/ai,
packages/utils, packages/telemetry
packages/hominem-auth           Standalone Swift auth package (email OTP, session store, SwiftUI sign-in); Omiro reaches it through modules/hominem-auth-bridge
packages/waveform-react-native  Expo binding over WaveformCore/WaveformUI (VoiceOrb)
packages/thames-core            Dependency-free Watch runtime/link/decision/presentation/telemetry Swift products

services/api/                   Hono API, auth authority, Postgres data, generation, speech, workers
```

## Navigation and provider shell

- `app/_layout.tsx` owns the root provider chain and boot: `GestureHandlerRootView` → `SafeAreaProvider` → `KeyboardProvider` → `QueryClientProvider`/`PersistQueryClientProvider` → `AuthProvider` → `PostHogProvider`, plus the splash overlay, error boundary, auth redirect, restore of the last thread, and speech-heard reporting.
- `app/(auth)/` is the unauthenticated OTP flow. `app/(protected)/_layout.tsx` enforces signed-in access, mounts the app-lock gate, and wraps content in `ApiProvider`, `TaskSyncProvider`, `SystemLinks`, `WatchBridgeProvider`, and the side drawer.
- `app/(protected)/(tabs)/` holds the list screens for Chats, Notes, and Tasks. There is no tab bar: the side drawer is the main navigation switcher, and `app/(protected)/index.tsx` resumes the last chat/note or opens a new chat.
- Detail screens live under `app/(protected)/chats/[id].tsx`, `notes/[id].tsx`, `health/*`, `settings/index.tsx`, and `time/[source]/[id].tsx`. Thread screens replace rather than stack so edge-pull opens the drawer.
- `SideDrawer` exposes search, new chat/note, pinned items, recent chats/notes, “See all” pages, Settings, Health, and Tasks. Pinning is server-backed and shared with the sidebar query.

## Data and state boundaries

- **API surface:** Omiro reads and mutates through `@hominem/rpc` (with inferred Hono types) and `@hominem/chat`. The app has no database dependency and no legacy OpenRouter credential/budget/spend path.
- **Identity:** `HominemAuthBridge` wraps native cookie/session handling against the Hominem API; sign-in is email OTP. `clearLocalSessionState` clears the React Query cache, persisted cache, local store, task database, and Spotlight index on sign-out.
- **Query cache:** `PersistQueryClientProvider` persists successful `inbox`, `notes`, `chats`, and `tasks` queries in MMKV (7-day max age) for instant launch. Restored chat/inbox data is refreshed; live drafts, generation checkpoints, resume targets, appearance, app lock, and settings preferences also live in MMKV/SecureStore as appropriate.
- **Chat generation:** `@hominem/chat/client` streams over the XHR transport using AG-UI events. Live text stays in a dedicated streaming store rather than in React Query; generation checkpoints and handoffs let a new-chat controller transfer into the chat screen without opening a second stream. `useSendMessage` / `useStartChat` reuse generation ids on ambiguous retries; `useWatchTranscriptSender` supplies the Watch turn UUID as a caller-owned generation id for idempotent Watch retries.
- **Tasks:** Tasks are Omiro-owned rows in a local SQLite database (`omiro-tasks.db`, WAL) with a durable outbox and cursor-based RPC sync. Reads and writes happen locally first; sync pushes queued create/update/complete/delete ops then pulls changes. UI reads react to task-service subscriptions; account sign-out clears the database.
- **Durable outbox:** An isolated outbox container owns SQLite rows (`omiro-outbox.db`), staged assets (`Omiro/Outbox`), ordering/leases, retries, recovery, and cross-feature UI snapshots; `phone-voice-turn` and `watch-chat-turn` plug-ins provide chat-turn execution and reconciliation. See [`./durable-outbox.md`](./durable-outbox.md).
- **Notes:** Notes are server-backed; the editor debounces saves (600 ms), flushes on blur/background/unmount, retries on reconnect, and updates inbox query caches. Pending note saves are in-memory, not a relaunch-persistent outbox.
- **Health:** Health records are server-backed RPC data. Apple Health weight/workout reads are paged on-device and pushed in batches using HealthKit sample UUIDs as `externalId` for server upserts. Kitchen mutations are serialized through the server kitchen RPC.
- **Time planning:** Natural-language parsing (`POST /api/tasks/parse`) receives only the user's text, time, and zone. Calendar reads/writes, availability search, event matching, and the system calendar editor happen on-device through EventKit (`OnDeviceAI`).
- **Watch:** WatchConnectivity carries plain dictionaries between `WatchAdapters.swift` and `OmiroWatchBridgeModule.swift`. Watch decisions live in `packages/thames-core`; the phone syncs state snapshots to the Watch, receives commands, copies transferred recordings into `Omiro/PendingWatchRecordings` under Application Support, and emits `onRecording` to JS. `WatchBridgeProvider` publishes phone state and routes transcriptions into the existing chat send path; Watch clips stay durable until the chat send succeeds.

## Native modules and shared Swift packages

| Module / package | Surface |
| ---------------- | ------- |
| `modules/hominem-auth-bridge` | Native session cookies, email OTP, profile update, sign-out for the Hominem API |
| `modules/omiro-health` | HealthKit authorization (read-only weights/workouts), paged sample queries |
| `modules/omiro-system` | Quick action links, Core Spotlight indexing/removal, on-device Vision text recognition, HTML→PDF rendering |
| `modules/omiro-intents` | App Intents/Shortcuts: Add Note, Start Chat, Ask Omiro, Add Task; intent donation |
| `modules/on-device-ai` | EventKit calendar permissions, event summaries/drafts/editing, availability openings, matching, store-change events |
| `modules/reminders` | EventKit Reminders permission, list/create/update/complete/delete, store-change events |
| `modules/voice-transcriber` | Speech permission, Parakeet on-device speech model download/status/warm, live partial transcripts, file transcription |
| `modules/watch-bridge` | `OmiroWatchBridge`: activation/link state, status publishing (application context + live send), command forwarding, durable recording copy/recovery/dedupe, background task completion |
| `@thecharlesponti/waveform-react-native` | `VoiceOrb`: native spectrum sphere for recording/thinking/speaking/dock states, backed by `WaveformCore`/`WaveformUI` |
| `packages/thames-core` | `WatchLinkModel`, `WatchDecision`, `WatchRuntime`, `WatchPresentation`, `VoiceTelemetry`; consumed by the Watch target |

## Build, config, and release

- `app.config.js` selects identity from `APP_ENV` (or `EAS_BUILD_PROFILE` when present): development/E2E use `com.pontistudios.hakumi.dev` / `Omiro Dev` / `hakumi-dev`; production uses `com.pontistudios.hakumi` / `Omiro` / `hakumi`. Production enables Expo Updates/fingerprint and the distribution-identity plugin; development and E2E disable OTA updates.
- Prebuild plugins build the native project: each module's `app.plugin.js` declares its own native config, including the Swift packages it needs (`voice-transcriber` attaches `Transcribe`, `hominem-auth-bridge` attaches local `packages/hominem-auth`); `withWaveformOrb` attaches the local waveform package; `withWatchApp` copies Watch sources, creates the `OmiroWatch` watchOS target, links the five `packages/thames-core` products, adds the app target dependency, and embeds `OmiroWatch.app`; privacy/local-notifications/distribution plugins handle manifests and entitlements.
- Entitlements/permissions in `app.config.js`: Siri, HealthKit (read-only), shared speech-model App Group, microphone/speech recognition, full calendar access, Reminders, location when choosing media, camera/photo library, Face ID, and local notifications. `ios/` is generated; `tests/scripts/native-hash.sh` fingerprints dependencies, config, modules, plugins, Watch sources, and `packages/thames-core` so dev-client rebuilds are detectable.
- Deployment targets: app iOS 26.5 via `expo-build-properties`; `OmiroWatch` watchOS 10.0 in `plugins/withWatchApp.js`. The Watch bundle id is `<ios.bundleIdentifier>.watchkitapp` with companion `WKCompanionAppBundleIdentifier` set to the app id.
- Release runs locally from the maintainer's machine: `just mobile check` → `pnpm build:prod:local` → `pnpm submit:local` → TestFlight. The `omiro-release` skill has the full runbook and identity checks. `apps/omiro/README.md` covers dev-client rebuilds, simulator/device setup, LAN API configuration, and speech-model sharing with Thames.
- Observability: New Relic React Native agent runs in production when an app token is set; PostHog captures auth/app events; `@hominem/telemetry` logs structured events; `withPrivacyManifest` aggregates privacy reasons. Store review is requested after seven active days.

## Validation

From `apps/omiro`:

```bash
pnpm test
pnpm typecheck
pnpm lint
pnpm format:check
pnpm export:embed:ios
```

For native/config changes, also run `APP_ENV=development pnpm exec expo prebuild --platform ios --no-install`, `pod install` in `ios/`, `xcodebuild -scheme OmiroWatch -destination 'generic/platform=watchOS Simulator'`, and `xcodebuild -workspace ios/OmiroDev.xcworkspace -scheme OmiroDev -destination 'generic/platform=iOS Simulator'`. `just mobile check` runs the CI-equivalent mobile lane; `just mobile maestro <flow>` runs simulator evidence flows. The root `pnpm knip` checks workspace exports. Details and current evidence are in [Migration](./migration.md).

## Read next

- Product surfaces and behaviors: [Features](./features.md)
- Migration state, decisions, gaps, and open work: [Migration](./migration.md)
- Setup and release commands: [`../README.md`](../README.md), [`../AGENTS.md`](../AGENTS.md)
