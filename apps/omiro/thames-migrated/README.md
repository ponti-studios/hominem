# Thames-migrated staging

Code ripped out of Thames on 2027-01-01 that has no working Omiro home yet.
Nothing here is imported by the app; `tsconfig.json` does not include this
directory, and no podspec globs it. It exists so the code survives the Thames
deletion inside hominem, next to where it will land.

## RN UI (needs a rewrite against server data, then move to the dest)

| File | Future home | Blocker |
| --- | --- | --- |
| `ui/memory/MemoryRiver.tsx`, `RiverList.tsx`, `RiverParts.tsx`, `RiverRows.tsx`, `riverStyles.ts` | `components/memory/` | Bound to Thames `useMemoryRiver`/`NativeMemory` bridge and Thames theme primitives; helpers (`memory-format`, `memory-river`) already migrated. Needs a server-facts source + omiro theme ports. PRD: `../docs/memory-river.md`. |
| `ui/sheets/VoicePicker.tsx`, `VoicePreviewGlyph.tsx`, `voicePickerStyles.ts` | `components/chat/` | Pure logic migrated to `services/chat/speech-voice.ts` + `speech-catalog.ts` + `voice-gender.ts`; picker UI needs omiro theme/list primitives and a preview-playback path (omiro `audio-playback.service`). |
| `ui/sheets/SpeechPackRows.tsx` | `components/settings/` (or retire) | Bound to the deleted native SpeechPacks bridge; only useful if SenseVoice/Asia pack below lands. |

## Swift (needs Expo-module/plugin wiring, then move to the dest)

| File | Future home | Blocker |
| --- | --- | --- |
| `swift/ios/Thames/Diagnostics.swift` | `modules/omiro-system/ios/` (subset only) | Drop NewRelic ThamesTurn taxonomy (deleted ConversationModel); wire `watchConfig`/`watchLog` through `modules/watch-bridge`. |
| `swift/ios/Thames/HeadsetSupport.swift` | `modules/voice-transcriber/ios/` | Standalone (AVAudioSession pinning, CuePlayer, MPRemoteCommand). Register in module podspec. |
| `swift/ios/Thames/TalkIntent.swift` | `modules/omiro-intents/ios/` (Talk intent) + `modules/omiro-system/ios/` (FileRequest mailbox) | Rename Thames→Omiro, `thames://`→`hakumi://`; FileRequest may already be covered by Expo linking — check prebuild config first. |
| `swift/ios/Thames/SpeechPackBridge.swift` | `modules/voice-transcriber/ios/SpeechModel.swift` (Asia SenseVoiceSmall part only) | Europe/Parakeet already migrated; extract the Asia pack state/download surface. |
| `swift/ios/ThamesControls/ThamesControls.swift` | new `ios/OmiroControls` widget extension via prebuild plugin | Needs a ControlWidget target; update deep link + glyph symbol. |
| `swift/watchOS/ThamesWatch/WatchDiagnostics.swift` | `watch/OmiroWatch/` + receiver in `modules/watch-bridge` | Sentry start from phone-supplied config; no Sentry use in omiro watch today. |
| `swift/watchOS/ThamesWatchWidget/ThamesComplication.swift` | new `watch/OmiroWatchWidget/` via `plugins/withWatchApp.js` | Needs widget target in the watch plugin; rename glyph/URL. |

Knip: `apps/omiro` ignore entries in the root `knip.json` cover this staging
dir and the not-yet-wired migrated services (`speech-voice`, `speech-catalog`,
`voice-gender`, `saved-value`, `cue-settings`, `watch-orb-settings`,
`use-web-search-setting`, `offline-queue`). Delete each entry as its file
gets imported by real app code.
