> Migrated from Thames on the 2027-01-01 rip-up (branch `feat/thames-migration-rip-up`). Thames bundle/story specifics below are superseded by Omiro (`com.pontistudios.hakumi`); treat device-workflow facts as still-valid where they don't name Thames targets.

# Transcribe on this phone

An opt-in switch (Settings > Sound cues) that writes down your recordings on the phone, so we skip the
transcription call. Off by default. Three routes, tried in this order for each recording:

1. A downloaded **pack** that covers your phone's language (below).
2. Apple's own speech model (iOS 26+; the system downloads its English model once).
3. The cloud, like before. Anything above failing, running too long or hearing nothing lands here.

The Europe model is shared with Omiro through the `group.io.ponti.speech` App Group: one download
serves both apps, and removing it in either removes it for both.

## What it does

- On: the turn takes the two-call route. `AppleTranscriber` (`ThamesCore/.../Adapters/AppleTranscriber.swift`)
  writes the words, then the reply is made from text. The one-call audio route is skipped on purpose,
  because that route is what listens to the audio in the cloud.
- Off, iOS older than 26, no model yet, or nothing heard: the cloud route like before.
- The English model downloads once, by the system. Nothing else goes over the network.
- The setting lives in the `on-device-transcription` file (`{"enabled": true}`), written by
  `src/settings/onDeviceTranscriptionSettings.ts`, read by `FileSettings.transcribesOnDevice()`.

## Packs you download

Two rows under the switch (design: `docs/design/on-device-models.html`, option B). The round button
downloads, shows a ring while it runs, then a tick; tapping the tick removes the files.

| Pack | Model | Size | Languages |
|---|---|---|---|
| Europe | Parakeet redux | about 220 MB | 25 European languages, English included (iOS 18+) |
| Asia | SenseVoiceSmall, int8 | about 240 MB | Mandarin, Cantonese, Japanese, Korean (it hears English too, but English goes to Europe) |

- `SpeechPacks` (`ThamesCore/.../Adapters/SpeechPacks.swift`) downloads through the FluidAudio package
  into `Application Support/FluidAudio/Models`, keeps the loaded model, and reports state to
  `SpeechPackBridge` (`ios/Thames`), which sends a `speechPacks` event to `useSpeechPacks`.
- The language comes from the phone's locale (`SpeechPack.covering`). Parakeet does not guess the
  language, so the locale is passed as a hint when it is one the model knows.
- Hindi, Thai, Vietnamese, Indonesian, Arabic and Turkish are in neither pack, so they use Apple's
  model (if it supports them) or the cloud.
- SenseVoice reads at most about 108 seconds at once; a longer recording falls through to Apple or the cloud.
- Test it: `swift test --filter SpeechPacksTests`. `THAMES_PACKS=1 swift test --filter SpeechPacksLiveTests`
  downloads both packs for real and transcribes a fixture.

## How good is it (Mac benchmark, 11 clips)

| | WER | per clip |
|---|---|---|
| Apple | 13.9% | 0.19 s |
| Parakeet v3 | 12.1% | 0.09 s |

Both format numbers the same way, so the WER is a bit inflated for both. These are Mac numbers with
clean read speech; the real test is your voice on the phone.

## Not built yet

- Streaming words live while you talk (the real edge of Apple's model).
- Content-free telemetry for which route heard a turn, and for download start, finish and failure.
- A cellular warning before a download (the note says Wi-Fi is best, nothing stops cellular).
- A benchmark of redux and SenseVoice next to Apple and Parakeet v3 (the table above is v3), and licence
  checks for FluidAudio and the models before a TestFlight build.
