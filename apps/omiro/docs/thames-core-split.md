> Migrated from Thames on the 2027-01-01 rip-up (branch `feat/thames-migration-rip-up`). Thames bundle/story specifics below are superseded by Omiro (`com.pontistudios.hakumi`); treat device-workflow facts as still-valid where they don't name Thames targets.

# ThamesCore split: target map

> Status 2026-12-17: historical map, superseded by the current-state section in `omiro-migration-inventory.md`. The package has been copied and split into `../hominem/packages/thames-core/` and the duplicate `ThamesCore/` checkout directory was removed from Thames.

Date: 2026-12-12. Companion to `omiro-migration-inventory.md`. This is the map I would split `ThamesCore` by before moving it into the hominem monorepo and exposing it to omiro through Expo modules. Sizes are non-test lines from the current files.

## 1. Why a plain folder-by-folder split doesn't work

The folders are not layers today. I mapped every top-level type to the file that declares it, then every other folder that names it:

- **Conversation, Telemetry, Credentials and Memory form cycles.** Telemetry classifies errors from Conversation, Adapters and Memory (`TurnError`, `ProviderError`, `NothingHeard`, `KeepOutcome`), while Conversation, Memory and Adapters send Telemetry events. Credentials uses `HominemMemoryService`'s URL helpers, and Memory uses `HominemSharedKeychain` from Credentials.
- **Conversation uses Adapter types directly:** `ProviderError`, `ResponsesStream.Failure`, `Microphone`, `MicrophoneStartFailure`, `Speaking`, `ThinkFilter`, `Locked`, `DocumentReader` and `DocumentError`. The ports exist (`Ports.swift`), but these leak around them.
- **The Adapters folder mixes three things:** the interfaces the engine needs, the real OpenRouter, audio and file code, and pure helpers (`ThinkFilter`, `Locked`, `Splitting`).

The fix is a bottom layer that holds only values, errors and interfaces, then extracting about ten types into it. After that the graph is acyclic.

## 2. Targets and what depends on what

```
                         ThamesModel   (no dependencies, builds on watchOS/Linux)
                      /      |        \        \
          ThamesTelemetry    |         \        \
            /       \        |          \        \
   ConversationCore  WatchCore+Shapes   ModelClient  VoiceIO  DeviceServices  Credentials  Transcription
                                                                                   |
                                                                                 Memory
                      ThamesEngine  = ConversationCore + ModelClient + VoiceIO + DeviceServices
                                      + Credentials + Memory + Transcription   (the one the Expo module imports)
```

| Target | Role | Files | Lines | External dependencies |
| --- | --- | ---: | ---: | --- |
| `ThamesModel` | Values, errors, interfaces (ports), the pure helpers | 11 | 1,688 | none |
| `ThamesTelemetry` | Content-free events and the `Telemetry` protocol | 1 | 366 | ThamesModel |
| `ConversationCore` | The turn state machine and its extensions | 14 | 2,269 | ThamesModel, ThamesTelemetry |
| `ModelClient` | OpenRouter chat, speech, hearing, titles and streams | 7 | 1,030 | ThamesModel; Foundation only |
| `VoiceIO` | Microphone, playback, chunked voice, spectrum, orb host | 9 | 1,633 | ThamesModel; AVFoundation, `waveform` |
| `DeviceServices` | Files, settings storage, network watcher, document reader | 6 | 828 | ThamesModel; Network |
| `Transcription` | Apple transcriber, speech packs, voice samples | 3 | 324 | ThamesModel; FluidAudio, `transcribe` |
| `Credentials` | Credential issuer, Keychain, budget, credit, account link | 6 | 490 | ThamesModel; `HominemAuth`, Security |
| `Memory` | SQLite store, API service, river, note keeper | 7 | 1,522 | ThamesModel, ThamesTelemetry, Credentials; GRDB |
| `WatchCore` | Watch screen decisions and the phone-snapshot fold | 6 | 1,259 | ThamesModel, ThamesTelemetry, Shapes |
| `Shapes` | Generated icons, colors, SVG paths (SwiftUI) | 6 | 521 | none |
| `ThamesEngine` | Composition root: builds the real graph the app uses (today this wiring is in `ios/Thames/ConversationBridge.swift`) | new | n/a | the targets above |

**Total 11,930 lines.**

Rules that keep it acyclic:

- `ThamesModel`, `ThamesTelemetry`, `ConversationCore`, `WatchCore` and `Shapes` may not import AVFoundation, Network or Security. That keeps them buildable on watchOS and fast to test on macOS.
- A target never depends on one listed to its right in the diagram; adapters depend on `ThamesModel`, never on `ConversationCore`.
- Anything that crosses a target becomes `public`. Today most of it is `internal`, so this is a large mechanical edit and it goes against Thames's "narrowest access control" rule. Keep the public surface per target as small as the diagram needs, and let Periphery check it.

## 3. File assignments

### `ThamesModel` (1,688 lines)

- `Adapters/ThinkFilter.swift` (90)
- `Conversation/Activity.swift` (205)
- `Conversation/Cost.swift` (99)
- `Conversation/Document.swift` (40)
- `Conversation/Failures.swift` (249)
- `Conversation/Models.swift` (381)
- `Conversation/Ports.swift` (215)
- `Conversation/Reply.swift` (40)
- `Conversation/Screen.swift` (76)
- `Conversation/Watch.swift` (127)
- `WatchStatus.swift` (166)

### `ThamesTelemetry` (366 lines)

- `Telemetry/Telemetry.swift` (366) **split:** `NothingHeard`, `TurnError`, `KeepOutcome` come from ThamesModel

### `ConversationCore` (2,269 lines)

- `Conversation/ConversationModel+Caption.swift` (16)
- `Conversation/ConversationModel+Cost.swift` (14)
- `Conversation/ConversationModel+File.swift` (137)
- `Conversation/ConversationModel+Files.swift` (70)
- `Conversation/ConversationModel+History.swift` (141)
- `Conversation/ConversationModel+Offline.swift` (199)
- `Conversation/ConversationModel+Search.swift` (14)
- `Conversation/ConversationModel+Timing.swift` (87)
- `Conversation/ConversationModel+Title.swift` (41)
- `Conversation/ConversationModel+Turn.swift` (836)
- `Conversation/ConversationModel+Watch.swift` (135)
- `Conversation/ConversationModel.swift` (471)
- `Conversation/Search.swift` (26)
- `Conversation/Titling.swift` (82)

### `ModelClient` (1,030 lines)

- `Adapters/ChatStream.swift` (91)
- `Adapters/OneShot.swift` (44)
- `Adapters/OpenRouter+Hear.swift` (267)
- `Adapters/OpenRouter+Speech.swift` (50)
- `Adapters/OpenRouter+Title.swift` (54)
- `Adapters/OpenRouter.swift` (390) **split:** ProviderError, ProviderCall → ThamesModel
- `Adapters/ResponsesStream.swift` (134) **split:** `Failure` → top-level `StreamFailure` in ThamesModel

### `VoiceIO` (1,633 lines)

- `Adapters/AudioSession.swift` (49)
- `Adapters/ChunkedVoice.swift` (290)
- `Adapters/DeviceAudio.swift` (319) **split:** `Microphone`, `MicrophoneStartFailure`, `Audio*` ports → ThamesModel; the AVFoundation device stays
- `Adapters/PhoneMicrophone.swift` (135)
- `Adapters/Playback.swift` (325)
- `Adapters/SpeechSpectrum.swift` (248)
- `Adapters/Splitting.swift` (135)
- `Adapters/VoiceOrb.swift` (71)
- `Adapters/WAV.swift` (61)

### `DeviceServices` (828 lines)

- `Adapters/DiskFiles.swift` (40)
- `Adapters/DocumentReader.swift` (132)
- `Adapters/FileSettings.swift` (310) **split:** `Speaking`, `SpeechModel`, `Settings` types → ThamesModel; file storage stays
- `Adapters/FileSpend.swift` (69)
- `Adapters/NetworkWatcher.swift` (48) **split:** `Locked` → ThamesModel
- `Adapters/RecordFile.swift` (229)

### `Transcription` (324 lines)

- `Adapters/AppleTranscriber.swift` (88)
- `Adapters/SpeechPacks.swift` (194)
- `Adapters/VoiceSamples.swift` (42)

### `Credentials` (490 lines)

- `Credentials/AccountLink.swift` (37)
- `Credentials/Budget.swift` (88)
- `Credentials/Credentials.swift` (176) **split:** `KeySource`, `CredentialProblem`, `MissingKey` → ThamesModel
- `Credentials/Credit.swift` (55) **split:** `CreditSource` → ThamesModel
- `Credentials/HominemCredentialIssuer.swift` (83) **split:** `HominemSharedKeychain` stays here; uses Memory statics, see 9
- `Credentials/KeychainCredentialStore.swift` (51)

### `Memory` (1,522 lines)

- `Memory/HominemMemoryService.swift` (188) **split:** `encoded`, `isNotFound` statics → Credentials
- `Memory/MemoryAccount.swift` (400)
- `Memory/MemoryPorts.swift` (102)
- `Memory/MemoryRiver.swift` (112)
- `Memory/MemorySample.swift` (75)
- `Memory/MemoryStore.swift` (446)
- `Memory/NoteKeeper.swift` (199)

### `WatchCore` (1,259 lines)

- `Watch/CheckingOrb.swift` (65)
- `Watch/StartingMotion.swift` (78)
- `Watch/WatchCore.swift` (318)
- `Watch/WatchModel+Requests.swift` (11)
- `Watch/WatchModel.swift` (630)
- `Watch/WatchPorts.swift` (157)

### `Shapes` (521 lines)

- `Shapes/Catalog.generated.swift` (100)
- `Shapes/ColorSupport.swift` (39)
- `Shapes/Colors.generated.swift` (53)
- `Shapes/IconShape.swift` (61)
- `Shapes/SVGPath.swift` (205)
- `Shapes/ShapeIcon.swift` (63)

### Moved, not just assigned

These files are assigned above but are not a pure file move. They have to be split first:

| File | Split |
| --- | --- |
| `Adapters/OpenRouter.swift` | ProviderError, ProviderCall → ThamesModel |
| `Adapters/ResponsesStream.swift` | `Failure` → top-level `StreamFailure` in ThamesModel |
| `Adapters/DeviceAudio.swift` | `Microphone`, `MicrophoneStartFailure`, `Audio*` ports → ThamesModel; the AVFoundation device stays |
| `Adapters/FileSettings.swift` | `Speaking`, `SpeechModel`, `Settings` types → ThamesModel; file storage stays |
| `Adapters/NetworkWatcher.swift` | `Locked` → ThamesModel |
| `Credentials/Credentials.swift` | `KeySource`, `CredentialProblem`, `MissingKey` → ThamesModel |
| `Credentials/Credit.swift` | `CreditSource` → ThamesModel |
| `Credentials/HominemCredentialIssuer.swift` | `HominemSharedKeychain` stays here; uses Memory statics, see 9 |
| `Memory/HominemMemoryService.swift` | `encoded`, `isNotFound` statics → Credentials |
| `Telemetry/Telemetry.swift` | `NothingHeard`, `TurnError`, `KeepOutcome` come from ThamesModel |

## 4. Extractions, in the order I would do them

Each one is small, keeps the old module compiling, and can be a commit of its own, so the spike never has a broken build for more than a step.

1. Create the `ThamesModel` target and move `WatchStatus.swift`, `Conversation/{Activity,Cost,Document,Reply,Screen,Watch,Failures,Ports,Models}.swift` and `ThinkFilter.swift` into it. Make what other files use `public`.
2. Pull the leaked types into it: `ProviderError` and `ProviderCall`, `StreamFailure`, `Microphone` and `MicrophoneStartFailure`, `Speaking` and `SpeechModel`, `Locked`, `KeySource`, `CreditSource`, `CredentialProblem`, `MissingKey`, `AudioRoute`, `NothingHeard`, `TurnError`, `KeepOutcome`.
3. Add a `DocumentReading` port (Conversation calls `DocumentReader.read` directly today) and leave the reader in `DeviceServices`.
4. Create `ThamesTelemetry` and move `Telemetry.swift` into it.
5. `ConversationCore` now compiles on its own. Run its tests before going on.
6. Move the adapters into `ModelClient`, `VoiceIO`, `DeviceServices` and `Transcription`, one target at a time.
7. Move the URL and Keychain statics out of `HominemMemoryService` into `Credentials`, so `Memory` depends on `Credentials` and not the reverse.
8. Split `WatchCore` and `Shapes` and check they build for watchOS.
9. Add `ThamesEngine` and port `ConversationBridge`'s wiring into it.

## 5. Tests

The current `ThamesCoreTests` folders map as follows. The shared `AudioFakes`, `Fakes`, `Rig`, `LoopbackServer` and `Fixtures` go into a `ThamesTestSupport` target.

| Today | Goes to |
| --- | --- |
| `Conversation/*` (ConversationModelTests, StateTests, SearchTests, FileTests, TitlingTests, CostCounterTests, FailureMessageTests, TranscriptionFailureTests, WatchFlowTests; `Fakes`, `Rig`) | `ConversationCoreTests` (the failure-message tests go with `ThamesModelTests`) |
| `Adapters/{OpenRouter,ChatStream,ResponsesStream,Speech}Tests`, `LoopbackServer`, `MP3` | `ModelClientTests` |
| `Adapters/{Audio,SpeechSpectrum,VoiceOrbImage}Tests`, `AudioFakes` | `VoiceIOTests` |
| `Adapters/{Storage,DocumentReader}Tests` | `DeviceServicesTests` |
| `Adapters/{AppleTranscriber,SpeechPacks,VoiceSamples}Tests` | `TranscriptionTests` |
| `Adapters/ThinkFilterTests` | `ThamesModelTests` |
| `Credentials/*` | `CredentialsTests` |
| `Memory/*` | `MemoryTests` |
| `Telemetry/*` | `ThamesTelemetryTests` |
| `Watch/*`, `WatchStatusTests` | `WatchCoreTests` |
| `Shapes/ShapesTests` | `ShapesTests` |
| `EndToEnd/*` (loopback server, latency benchmark, live OpenRouter test) | `ThamesEngineTests` |

## 6. How it meets omiro

- **Expo modules, fewer than targets:** `thames-engine` (imports `ThamesEngine`), `thames-memory` (imports `Memory`), and a native orb view (from `waveform`).
- **`Transcription` should merge with omiro's `voice-transcriber` and Parakeet (PON-529)**, not sit next to them. Decide this before moving the files.
- **`Credentials` overlaps omiro's auth.** Omiro's bridge pins `HominemAuth` v0.2.0 and `ThamesCore` pins `hominem-swift` 0.3.x. They have to resolve to one version before `Credentials` can ship in omiro.

## 6a. What the product decisions change in this map

Decided 2026-12-12 (see `omiro-migration-inventory.md`): chat-first home with voice as a mode, and voice conversations synced to the Hominem account.

- **A new port in `ThamesModel`: `ConversationStore`.** Today the engine reads and writes history, titles and pending turns through the local files in `DeviceServices` (`DiskFiles`, `RecordFile`, `FileSettings`, `FileSpend`). With server history as the source of truth, the engine talks to a store interface. Two adapters implement it: a remote one (the Hominem chat API, supplied by omiro's JS or a Swift client) and a local outbox for offline turns.
- **`DeviceServices` gets smaller.** The conversation-file parts become the outbox; settings and spend files stay unless billing also moves server side.
- **`Memory` is under question.** If memory comes from the API, the GRDB store and the `Memory` target shrink to the river view-model, and the `GRDB` dependency may go.
- **`ThamesEngine` takes the store as an input** instead of constructing the local files, so omiro decides which adapter the app uses.

## 7. Checks, and what they turned up

My first cross-reference script matched type names, and some names are generic. I checked the doubtful ones by hand:

- **False positives, nothing to do:** `Memory/MemoryAccount.swift` has its own nested `Step`; `Shapes/Catalog.generated.swift` only has a nested `Voice` enum and the word "Speaking" in a string, so `Shapes` really has no dependencies; the `Reply` in `AccountLink` and `HominemCredentialIssuer` is a private struct of each file, not `Conversation/Reply.swift`.
- **Real edge, confirmed:** `KeepOutcome` is a public enum in `Memory/NoteKeeper.swift`, and `Telemetry` uses it. It moves to `ThamesModel`.
- **Real edge, confirmed:** `NothingHeard` is an internal struct in `Adapters/OpenRouter+Hear.swift`, and `Telemetry` uses it. It moves to `ThamesModel`.
- **Already in the right place:** `TurnError` is an internal enum in `Conversation/Failures.swift`, which this map puts in `ThamesModel`. It becomes `public`.

Still unchecked: that each extracted type has no hidden helper or extension in another file. The first extraction compile will show that.
