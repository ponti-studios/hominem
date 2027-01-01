> Migrated from Thames on the 2027-01-01 rip-up (branch `feat/thames-migration-rip-up`). Thames bundle/story specifics below are superseded by Omiro (`com.pontistudios.hakumi`); treat device-workflow facts as still-valid where they don't name Thames targets.

# Thames → Omiro inventory

## Current state (2026-12-17): what has left Thames

These pieces have moved out of this checkout and now live only in their new homes:

- **Swift package** (`ThamesCore/`: conversation engine, adapters, memory, credentials, Watch core/runtime, telemetry, Swift shape targets, tests and resources) → `../hominem/packages/thames-core/`. On 2026-12-17 the legacy monolith, resources, fixtures, dependencies, `VoiceShapes` codegen and shape generator were deleted; the package now contains only `VoiceTelemetry`, `WatchPresentation`, `WatchLinkModel`, `WatchDecision` and `WatchRuntime`. Run its tests there with `swift test`. It is committed in Hominem under PON-564 and covered by `validate-swift`, but not yet wired into Omiro. Omiro RN now uses Lucide icons through `AppIcon` (iOS/Android/web); Watch/Apple surfaces choose SVG assets or SF Symbols when ported, not generated Swift/TS.
- **Icon system (RN)**: Omiro replaced `expo-symbols` with `lucide-react-native` icons rendered via `react-native-svg` and mapped by `components/ui/icons.ts`; this is the chosen cross-platform pattern for the RN app.
- **Published `hominem-swift` package** → `../hominem/packages/hominem-swift/` inside the Hominem monorepo; Omiro now attaches the local package instead of resolving a remote repository. (`../still` and `../Thames/mac` still pin published versions.)
- **Waveform RN binding** (`../waveform/react-native`) → `../hominem/packages/waveform-react-native/` as a Hominem workspace package (`@thecharlesponti/waveform-react-native`); Omiro depends on it with `workspace:*` and its Expo plugin still attaches the `waveform` Swift package.
- **Killed shape codegen**: The remaining Thames JS keeps only frozen generated TypeScript files under `src/ui/generated/` (and `work.generated.ts`); `src/ui/generated/shapes.generated.test.ts`, the `shapes` npm script and the generator/catalogue in the Swift package were removed on 2026-12-17. New Omiro UI uses Lucide icons through `AppIcon` (or SF Symbols/Asset Catalog on Apple/Watch surfaces when chosen) instead.
- **Shared drawer UI** → `@ponti-studios/ui/native` (no local copy remains).
- **Omiro voice orb binding** → `../hominem/packages/waveform-react-native/` (`@thecharlesponti/waveform-react-native`), built over the `waveform` Swift package and already used by Omiro's chat voice mode.
- **Markdown chat export** (`src/services/exportConversation.ts`) → `apps/omiro/services/chat/export-chat.ts` in Hominem, wired into Omiro's chat actions menu as **Export chat**.
- **Memory list logic** (`src/domain/memory.ts`, `src/domain/river.ts`) → `apps/omiro/services/memory/memory-format.ts` and `memory-river.ts` in Hominem, ready for Omiro's memory list view.

The rest of this document is the original planning inventory; it describes what Omiro already has and what still needs a home or decision.

### What is still in Thames (not yet moved or disposed of)

- **Native app bridges and targets**: `ios/Thames/*` (conversation/memory/notes/speech-pack/diagnostics/menu/glass bridges, audio engine, WatchConnectivity, headset support, intents, launch splash, etc.), `ios/ThamesControls/`, `watchOS/ThamesWatch*/` (Watch UI/adapters/widget). These still import the moved `ThamesCore`; the Xcode project will not resolve it from this checkout until the remaining native code is migrated or retired.
- **Killed legacy billing/provider services**: `src/services/{access,budget,credit,spendLedger,costRate,OpenRouterProvider}.ts`, `src/domain/usageCost.ts` and their tests were deleted from Thames on 2026-12-17, along with the budget/credit/access schema definitions they used. Omiro account billing owns generation and speech, and Omiro auth/usage replace this path; remaining legacy UI files that imported these modules are still in Thames for retirement/review.
- **Remaining React Native app**: `App.tsx`, `src/domain/`, `src/hooks/`, `src/platform/`, `src/services/` (`diagnostics`, `offlineQueue`, `track`), `src/settings/`, `src/ui/` (conversation, dock, orb, memory, screens, sheets, primitives, generated TS shapes), tests and assets. These still include the native-bridge hooks (`useConversation`, `useMemory`, `useMemoryRiver`, `useKeepNote`, `useSpeechPacks`) and screens/components that referenced the killed billing/provider modules; most have no Omiro equivalent without native or API work.
- **Mac app (`mac/`), website (`site/`), operational/release scripts, Maestro flows, docs and PRDs**. The resource-generation scripts (`generate-sample-facts.mjs`, `generate-voice-samples.mjs`) were removed with the staging package's resources on 2026-12-17.
- **Legacy tooling/config still pointing at the moved Swift package and helpers**: `README.md`, `AGENTS.md`, `ios/Thames.xcodeproj/project.pbxproj`, `scripts/check-swift.sh`, and the remaining JS screens that still import the removed export/memory helpers (`src/ui/memory/*`, `src/ui/screens/HistoryScreen.tsx`) — update or retire alongside the remaining migration.

---

Date: 2026-12-12. Written to decide whether to retire Thames and move it into omiro. Sizes are non-test lines of code, from a quick count, so read them as "small / medium / big", not estimates.

## The short version

About 30k lines. Roughly a third is stuff omiro already has or can take as a plain JS port. The rest is one big decision plus four native things omiro has no home for yet.

**The one big decision: where does a turn run?**

- Thames runs the whole turn on the phone, in Swift (`ConversationModel`, ~3.7k lines + ~3.9k of adapters): record → transcribe → stream the reply → chunk it into speech → play it. It uses a per-user OpenRouter key from `HominemCredentialIssuer`, a $10 monthly budget, a spend ledger and an offline queue.
- Omiro runs a turn on the Hominem API (`@hominem/chat`, generation checkpoints, `useSendMessage`). It has no speech out of the loop, no budget and no offline queue.

Port the engine into omiro as an Expo module (big), or move voice turns to the server (big, and different). Everything else is smaller than this.

## 1. Already in omiro, drop it from Thames

| Thames | Omiro |
| --- | --- |
| Reply style, length, model pickers and prices | Same code now, via ui 7.0.0 and `@hominem/ai` |
| Conversation list / History | `components/inbox`, `app/(protected)/chats`, side drawer |
| Messages, markdown, copy, share, edit, regenerate | `components/chat/*`, `use-edit-message`, `use-regenerate-message` |
| Search sources sheet, web search | `chat-sources-sheet`, `use-chat-sources` |
| Keep as note | Omiro has notes (`app/(protected)/notes`, `chat-to-note-sheet`), so this is native there |
| Sign-in | `@ponti-studios/auth`, `hominem-auth-bridge` |
| Mic recording + level meter | `voice-transcriber` module, `useVoiceRecorder`, `RecordingLevelMeter` |
| Speak a reply | `chat-speak-button`, `audio-playback.service` (per message, not a live loop) |
| New Relic, analytics, network status | `newrelic-react-native-agent`, posthog, `use-network-status` |
| Reply-model price cache | Done (this work) |

## 2. Cheap JS port (days, not weeks)

Pure TypeScript with no native dependency, so they move almost as they are.

- `src/domain` (~900): conversation types, `usageCost`, `schemas`, `river`, `menuPulse`, `speechVoice`
- `src/settings` (~360), `src/hooks` (~470): saved-value store (omiro uses MMKV), voice gender, cue settings
- `src/services` (~820): `access`, `credit`, `budget`, `costRate`, `spendLedger`, `exportConversation`, `diagnostics`
- Settings screen, voice picker, diagnostics sheet, cost counter (~2.5k + 1.9k of UI)
- Memory river UI (~1.5k) if memory comes along (see section 4)

These depend on the engine decision in section 3, because the budget and spend code only makes sense if the turn runs on the phone.

## 3. The engine (the real decision)

All Swift today, in `ThamesCore`, with 10 test files that use real files, a real loopback HTTP server and real audio:

- `Conversation/` (~3.7k): turn state machine, titling, search, offline, files, timing
- `Adapters/` (~3.9k): OpenRouter chat/speech/hear, `ResponsesStream`, `ChunkedVoice`, `Playback`, `AudioSession`, `RecordFile`, `ThinkFilter`, `NetworkWatcher`
- `Credentials/` (~0.5k): credential issuer, keychain, budget, credit
- bridges in `ios/Thames` (~2.8k): `ConversationBridge`, `AudioEngine`, `MemoryBridge`, `SpeechPackBridge`, and others

Options:

1. **Port it as one Expo module in omiro.** Keeps behavior and tests. Biggest job, and omiro then has two ways to run a turn (server and phone).
2. **Move voice turns to the Hominem API.** Needs streaming STT and TTS endpoints, credits, and a way to keep the "no server in the loop, works offline" promise from `docs/THESIS.md`. Smaller on the phone, new work on the server.
3. **Keep Thames's engine in Thames.** The only way the rest of this stays cheap, but it is not a retirement.

## 4. Native, no omiro equivalent

| Thing | Size | Notes |
| --- | --- | --- |
| Voice orb | ~1.5k TS + `VoiceOrb.swift`, `EngineRecorder` | `waveform-ios` (SwiftUI) hosted in RN, fed by one `AVAudioEngine` tap. Omiro uses Skia/Nitro, no orb |
| Apple Watch app | ~1.8k watchOS + ~1.3k `WatchCore` + `WatchConnectivityBridge` | Needs a Watch target in omiro's Expo prebuild (config plugin or `expo-apple-targets`) |
| Watch complication, Control widget, `TalkIntent` | ~0.1k + intents | Omiro has `omiro-intents`, so the intent could merge; the widgets would not |
| Speech packs / on-device voices | `SpeechPacks.swift`, `SpeechPackBridge`, `speechCatalog` | Parakeet is being added to omiro on `feature/omiro-parakeet` (PON-529) and is meant to share one model |
| Memory (Swift `MemoryStore`, river, notes keeper) | ~1.5k Swift + ~1.5k UI | Omiro has no memory UI; the Hominem API already holds memories |
| Headset support, walk mode, launch splash | ~0.3k + `docs/prd/walk-mode.md` | Small once the engine exists |

## 5. Release and tooling

- **Toolchain:** Thames is bare React Native 0.87 (npm, `react-native-config`, CocoaPods checked in), minimum iOS 18. Omiro is Expo 58 with a prebuild, RN 0.88, pnpm. Thames needs converting, not copying.
- **Identity:** bundle id `io.ponti.thames`, its TestFlight testers and its App Store listing. Moving users means either keeping the id inside the omiro project or starting a new listing.
- **Scripts and docs:** `scripts/deploy-device.sh`, `deploy-testflight.sh`, Maestro flows, `capture-settings.sh` (labs screenshots), `site/` (Astro), 20+ PRDs, the Swift course. Each needs a new home or an archive.
- **Dependencies:** `@ponti-studios/captions`, `waveform` (pinned tag), `hominem-swift` `HominemAuth`. Omiro already uses `HominemAuth`.

## 6. Product conflict to settle first

`docs/THESIS.md` is a draft written by Claude, with a note from Charles in Oct 2026: Thames is for conversations, omiro is for one-offs and tool calls. Thames does not grow notes, tasks or history screens. Since then omiro has grown a chat that is close to Claude's. Retiring Thames means one app has to be both voice-first (tap, speak, hear it, calm screen) and chat-first. Decide which one the home screen is before porting anything.

## 7. If you go ahead, order I would do it in

1. Decide the product (section 6) and the engine (section 3).
2. Move the section 2 JS in, behind omiro's existing navigation, with no native work.
3. Engine as an Expo module, with `ThamesCore` tests moved with it.
4. Orb and speech packs (shared with Parakeet).
5. Watch target, complication and widgets last, since they only matter once a turn works.
6. Archive Thames after one TestFlight cycle with its testers on omiro.

## Decision (2026-12-12): port the engine as an Expo module

Charles chose option 1 in section 3. The product question in section 6 is settled below.

### What I checked

- Omiro already builds Swift packages through its Expo modules: its build checkouts include `FluidAudio`, `transcribe` and `HominemAuth`, which are three of `ThamesCore`'s five dependencies. So the dependency story is workable.
- The two that omiro doesn't have yet are `GRDB` (memory store) and `waveform` (orb). Both are plain SPM packages.

### Plan

1. **Spike (1 to 2 days).** Put `ThamesCore` where omiro can reach it as a local Swift package, with no copy. The best home is `hominem/packages/thames-core`, so `swift test` still runs its 10 test files and there is no new repo to publish. Add an Expo module `thames-engine` that starts one turn and reports state back to JS, and run it on the simulator. This proves the toolchain before anything else is ported.
2. **Engine API.** Rewrite Thames's old-style `RCT` bridges (`ConversationBridge`, `AudioEngineBridge`, `MemoryBridge`, `SpeechPackBridge`) with the Expo Modules API. Events out: state, partial transcript, reply text, cost. Calls in: start, stop, cancel, set voice, set model.
3. **Move the turn state and UI.** `useConversation`, the dock, history bar, conversation screen, behind omiro's navigation. Settle the home-screen question first.
4. **Account and money.** Make `ThamesCore` use omiro's sign-in, keep the credential issuer, budget and spend ledger. Decide whether Thames's $10 monthly cap carries over.
5. **Orb, speech packs, memory.** The orb with `waveform`; speech packs shared with Parakeet (PON-529); memory with GRDB.
6. **Watch.** A Watch target through a config plugin or `expo-apple-targets`, then the complication and Control widget.
7. **Release.** One TestFlight cycle with Thames's testers on omiro, then archive Thames.

### Risks to watch

- **Auth version skew.** Omiro's bridge pins `HominemAuth` v0.2.0 from a different repo. `ThamesCore` pins `hominem-swift` 0.3.x. Both need to resolve to one version in the same app.
- **iOS targets.** `ThamesCore` is iOS 18; omiro's native modules say 26.0 and its Expo config says 26.5. Check which one really applies before relying on iOS 18 APIs only.
- **Two ways to run a turn.** Until the server path is retired, omiro has text chat on the API and voice turns on the phone. Keep their history and titles in one place.
- **Release-please-style gates.** Omiro's hominem CI runs a Linear title check and `knip`. A big Swift move needs its own Linear issue and knip exclusions.

## Product decisions (2026-12-12)

1. **Home screen: chat first, voice as a mode.** Omiro's composer is home. A voice button starts voice mode inside the same chat screen: the composer turns into a voice dock (listening, thinking, speaking, with stop or pause), your transcribed words land in the chat as a user bubble, and the reply is read aloud while it streams in. There is no separate talk screen. This matches PON-527 ("make Omiro's chat feel like Claude"). It supersedes the line in `docs/THESIS.md` that says Thames is "not a chat window with a microphone button": that file is an inferred draft, and it needs rewriting or archiving with the app.
2. **Voice conversations sync to the Hominem account.** Voice turns still run on the phone, but they are saved to the same server history as text chats, so there is one conversation list and "keep as note" works on both.

### What these change in the plan

- **Step 3 (UI):** no separate Thames home. Voice mode is not a separate screen: it is the chat screen with a voice dock in place of the composer. The dock is rebuilt inside omiro's chat, and Thames's own history screen and orb screen are dropped.
- **A new storage port.** The engine's history, titles and pending turns come from `DiskFiles` and `RecordFile` today, local to the phone. They need a `ConversationStore` port with two adapters: the Hominem chat API (the source of truth) and a local outbox for offline turns that syncs when the network is back. Titling and "keep as note" move to the server path omiro already has.
- **Privacy.** Thames promises "turns stay on this iPhone", and Memory is off until you turn it on. Syncing breaks the first promise. It needs a one-time opt-in or a clear line in Settings before the first voice turn is saved, and Thames testers need telling before they update.
- **Memory.** Omiro's server already holds memories, so `Memory` (the on-phone GRDB store) is the next thing to question: probably keep the river UI, read from the API, and drop the local store. Decide that when step 5 starts.
- **Cost.** Thames's per-user key and $10 monthly cap exist because turns run on the phone against OpenRouter. Decide whether voice turns keep that cap or bill through the Hominem account like text chats.
- **Watch.** It stays a voice entry point. A turn started on the Watch lands in the same synced history.
