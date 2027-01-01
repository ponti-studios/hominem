# Omiro

The Apple-only interface to Hominem: an Expo / React Native iOS app with a thin watchOS companion.
It talks to the shared Hominem API for identity, chats, notes, tasks, health and account usage.
Agent rules for this tree are in [AGENTS.md](AGENTS.md), and the release runbook is the
[`omiro-release` skill](../../.agents/skills/omiro-release/SKILL.md).

## Run it

```bash
pnpm install
just mobile rebuild     # generate the iOS project, build + install the dev client, launch
just mobile run         # from then on: the normal JS/TS loop
```

Run `rebuild` again only after changing native dependencies, Expo config, config plugins,
permissions, entitlements or local native modules. `apps/omiro/ios` is generated and gitignored, so
it isn't a source tree. `just mobile doctor` checks your setup, and `just mobile setup` is the first
thing to run in any new checkout or worktree.

| Need                                                                         | Run                                                 |
| ---------------------------------------------------------------------------- | --------------------------------------------------- |
| First run, or a native/config change                                         | `just mobile rebuild`                               |
| Everyday JS/TS work                                                          | `just mobile run`                                   |
| CI-equivalent check (format, lint, API build, typecheck, test, export)       | `just mobile check`                                 |
| Maestro evidence on the simulator                                            | `just mobile maestro [flow-or-directory]`           |
| Argent authentication and chat pilot                                         | `just mobile argent [test-file]`                    |
| Install the current branch on a plugged-in iPhone (Release config, prod API) | `pnpm --filter @hominem/omiro build:install:device` |
| JS-only OTA (costs EAS minutes, so check first)                              | `just mobile update "<message>"`                    |

## How it's put together

```text
app/            Expo Router routes: (auth) OTP flow, (protected) shell, sheets
components/     Screens and UI: chat, composer, notes, tasks, time, health, settings, voice
hooks/          Screen, editor and recorder hooks
services/       API access, chat, notes, tasks, health, storage, sync, watch, outbox, AI glue
modules/        Local Expo native modules (Swift to JS), each with its own app.plugin.js
plugins/        Config plugins used at prebuild
watch/OmiroWatch/       watchOS SwiftUI app, bundled into the iOS target by prebuild
watch/OmiroWatchCore/   Swift package behind it: state machine, link model, runtime, telemetry
ios/            Generated Xcode project and Pods (gitignored)
```

Shared code comes from the monorepo: `@hominem/rpc` and `@hominem/chat` (API types and chat
transport), `packages/hominem-auth` (Swift auth), `packages/waveform-react-native` (the voice orb)
and `watch/OmiroWatchCore` (the Watch app's Swift logic). Omiro has no database dependency and reaches data only
through RPC.

- **Navigation:** there's no tab bar. The side drawer switches between Chats, Notes and Tasks, and
  `app/(protected)/index.tsx` resumes the last chat or note, or opens a new chat. Thread screens
  replace rather than stack, so edge-pull opens the drawer. The information architecture is
  user-owned (see AGENTS.md).
- **Providers:** the root chain is in `app/_layout.tsx`, and the protected shell adds `ApiProvider`,
  `TaskSyncProvider`, `SystemLinks`, `WatchBridgeProvider` and the drawer.
- **Identity:** email OTP through a native module (`modules/hominem-auth-bridge`) over the Swift
  `HominemAuth` package, which keeps the session in the Keychain. Sign-out clears the query cache,
  persisted cache, local store, task database and Spotlight index even if the server call fails.
- **Cache:** successful `inbox`, `notes`, `chats` and `tasks` queries persist in MMKV (7 days) for
  an instant launch. Drafts, generation checkpoints and preferences live in MMKV/SecureStore.
- **Chat:** `@hominem/chat/client` streams over XHR using AG-UI events. Live text sits in a
  dedicated streaming store, not React Query. Retries reuse the generation id so an ambiguous
  failure can't make a duplicate message or charge.
- **Tasks:** local SQLite (`omiro-tasks.db`, WAL) with its own outbox and cursor-based RPC sync.
  Reads and writes are local-first.
- **Voice and Watch turns:** protected by a durable outbox. See
  [services/outbox/README.md](services/outbox/README.md).
- **Notes:** server-backed, with a debounced editor (600 ms) that flushes on blur, background and
  unmount. Pending saves are in memory only, so they don't survive a relaunch.
- **Health:** server-backed. Apple Health weight and workouts are read on-device (read-only) and
  pushed in batches keyed by the HealthKit sample UUID.
- **Time planning:** `POST /api/tasks/parse` sees only the text, time and zone. Calendar and
  reminders reads and writes happen on-device through EventKit and are never mirrored to the server.
- **Watch:** WatchConnectivity carries plain dictionaries between the Watch app and
  `modules/watch-bridge`. The Watch's decisions live in `watch/OmiroWatchCore`. Recordings are
  copied to `Omiro/PendingWatchRecordings` and kept until the chat send succeeds.

### Native modules

Each module declares its own entitlements, Info.plist keys, Swift packages and App ID capabilities
in its `app.plugin.js` (see `plugins/defineModulePlugin.js`), so adding one can't ship half-wired.
`scripts/app-id-capabilities.js` prints what Apple's App ID needs for the current set. With
`--check` it compares that with the live App ID and exits 1 on a gap, and `--apply` enables what's
missing (`--env development|production`, default development). Both read `ASC_KEY_ID`,
`ASC_ISSUER_ID` and `ASC_KEY_PATH` from your shell. It never turns a capability off, and an app
group still has to be assigned in the Apple developer portal.

| Module                | What it does                                                               |
| --------------------- | -------------------------------------------------------------------------- |
| `hominem-auth-bridge` | Session cookies, email OTP, profile update and sign-out via `HominemAuth`  |
| `omiro-health`        | HealthKit authorization (read-only) and paged weight/workout queries       |
| `omiro-system`        | Quick actions, Spotlight indexing, on-device text recognition, HTML to PDF |
| `omiro-intents`       | App Intents and Shortcuts: Add Note, Start Chat, Ask Omiro, Add Task       |
| `on-device-ai`        | EventKit calendar access, event summaries, drafts, availability            |
| `reminders`           | EventKit Reminders sync                                                    |
| `voice-transcriber`   | Speech permission, on-device speech model, live and file transcription     |
| `watch-bridge`        | Watch link state, status publishing, commands, durable clip recovery       |

### Build identity

`app.config.js` picks the identity from `APP_ENV` (or `EAS_BUILD_PROFILE`). Development and E2E are
`com.pontistudios.hakumi.dev` / Omiro Dev / `hakumi-dev` with OTA off. Production is
`com.pontistudios.hakumi` / Omiro / `hakumi` with Expo Updates and the distribution-identity plugin.
The app targets iOS 26.5 and the Watch app watchOS 10. `tests/scripts/native-hash.sh` fingerprints
dependencies, config, modules, plugins, Watch sources and the Swift packages, so you can tell when a
dev-client rebuild is needed. New Relic runs in production when an app token is set.

## Point the app at an API

`EXPO_PUBLIC_API_BASE_URL` is the only API address the app uses. Put it in
`apps/omiro/.env.development.local` (it beats a variable set on the command line):
`http://localhost:4040` for the simulator, or a LAN/tunnel URL for a physical phone. Production
builds get it from the EAS production environment. Restart Metro with `--clear` after changing it.

### Develop on the simulator

Use the simulator for day-to-day work, voice included. It reaches everything on `localhost`, so
the LAN problems below never happen. Use a physical iPhone only for what the simulator can't do
(real speech recognition, real mic and speaker hardware).

**Run one API at a time**, on port 4040. Two APIs on one machine means two databases, two sets of
sessions and two addresses to keep straight. Check which kind is up before you debug anything that
touches AI:

```bash
curl -s http://localhost:4040/api/status   # providers.ai: scripted or openrouter
```

- **`scripted`** (`ENV=scripted`, `USE_SCRIPTED_AI=true`, from `.env.scripted`) gives canned replies
  and makes no real calls. Speech doesn't work in it: text-to-speech calls OpenRouter with a fake
  key, fails, and the API quietly falls back to text-only. "Nothing is spoken" there is expected.
- **`openrouter`** makes real calls (a few cents a turn) and needs `OPENROUTER_API_KEY` from
  `services/api/.env`.

For manual testing you want the scripted setup's infrastructure (its `hominem_e2e` database and
secrets, so your login carries over) with real AI on top. A migration you add must be applied to
`hominem_e2e` too (run `just db migrate` with `DATABASE_URL` pointing at it), or the API fails on
the new columns. This builds that environment from the repo root:

```bash
python3 - <<'PY'
import os, re
def parse(path):
    out = {}
    for line in open(path):
        line = line.strip()
        if not line or line.startswith('#') or '=' not in line:
            continue
        k, v = line.split('=', 1)
        out[k.strip()] = v.strip().strip('"\'')
    return out
api = 'services/api'
env = dict(os.environ)
env.update(parse(f'{api}/.env.scripted'))
env.update({k: v for k, v in parse(f'{api}/.env').items() if re.search('MODEL|VOICE|OPENROUTER', k)})
env.update(USE_SCRIPTED_AI='false', SERVICE_NAME='api')
os.chdir(api)
os.execvpe('pnpm', ['pnpm', 'exec', 'tsx', 'watch', '--tsconfig', 'tsconfig.dev.json', 'src/index.ts'], env)
PY
```

It runs under `tsx watch`, so it reloads on save. You can't tell from the child's command line;
look at its parent.

### Voice on the simulator

The simulator has no speech recognizer, so a recording can't be transcribed on it
(`RECOGNIZER_UNAVAILABLE`). In a development build only, setting
`EXPO_PUBLIC_DEV_VOICE_TRANSCRIPT="some text"` in `.env.development.local` makes that one failure
return that text as if it had been heard. It never applies on a device, to any other failure, or
outside development. Everything else is real: recording, sending, the reply, speech, playback.

To drive a spoken turn without a mic, make a speech file and play it into the simulator while it's
listening (Argent's `audio-input` tool does this):

```bash
say -o q.aiff "What is a good way to learn to play the guitar?"
afconvert -f WAVE -d LEI16@16000 -c 1 q.aiff q.wav
```

Tap the green button, play `q.wav`, tap stop. The dock goes Listening, Thinking, your message
appears, the reply streams and is spoken. `[voice-timing] turn` in the Metro log breaks the turn
into steps (transcribe, send, first words, reply ready, audio starts), which is where to look when
it feels slow.

To time a spoken reply with no app at all (spends real money, a few cents a run, needs `ffprobe`):

```bash
cd services/api
pnpm bench-voice        # model and speech calls straight at OpenRouter, with the key in .env
eval "$(pnpm --silent e2e:setup 2>/dev/null | grep 'export ')"   # once: signs in the test account
pnpm bench-voice-api    # the real chat API on :4040, the same request the phone sends
```

Tune it with `BENCH_LENGTHS=brief,standard,deep`, `BENCH_RUNS=3` and `BENCH_PROMPT`.
`bench-voice-api` reports when the first words, first clip and last clip arrive, the silence a
listener hears between clips, and what speaking adds to a text-only turn. If the first words arrive
in one burst at the end, something is holding the stream back.

### Debug build on a physical iPhone

Only for what the simulator can't check. The phone needs Metro and the API on your Mac's LAN
address, which brings problems the simulator never has:

- **Sign-in says `Invalid origin`.** Sign-in opens the API's hosted login in a browser sheet, so
  the origin is your LAN address, which Better Auth doesn't trust by default. Start the API with
  `ENV=scripted` and `MAESTRO_API_ORIGIN=http://<your-lan-ip>:4040`.
- **Replies are never spoken.** The API signs file URLs with `R2_ENDPOINT`, which is `localhost` in
  the scripted env, and on the phone that's the phone. Set `R2_ENDPOINT` and `R2_PUBLIC_URL` to
  `http://<your-lan-ip>:9000`.
- **The mic records nothing** (a tiny file and CoreAudio error `2003334207`) while the phone is
  attached to Device Hub or Argent's on-device runner (`xcodebuild test-without-build`). Stop the
  runner and disconnect Device Hub.
- **HealthKit is an entitlement,** so the provisioning profile must include it. Sign in to Xcode
  with the team's Apple ID. If the build says the profile "doesn't include the HealthKit
  capability", open `OmiroDev.xcworkspace`, select the phone and run once from Xcode so it
  regenerates the profile (headless builds only refresh it with `-allowProvisioningUpdates`). The
  capability also has to be enabled on the `com.pontistudios.hakumi.dev` App ID.

Set `EXPO_PUBLIC_API_BASE_URL=http://<your-lan-ip>:4040`. If `just mobile rebuild` can't build for
the phone (for example Expo fails with "Device Hub or Simulator is installed but is identified as
'com.apple.dt.Xcode'"), build and install by hand from `apps/omiro/ios`:

```bash
xcodebuild -workspace OmiroDev.xcworkspace -scheme OmiroDev -configuration Debug \
  -destination 'id=<phone-udid>' -derivedDataPath build/device \
  -allowProvisioningUpdates build
xcrun devicectl device install app --device <phone-name> \
  build/device/Build/Products/Debug-iphoneos/OmiroDev.app
```

Then open the app straight at Metro, since the dev client's picker often finds no servers:

```bash
xcrun devicectl device process launch --device <phone-name> --terminate-existing \
  --payload-url "hakumi-dev://expo-development-client/?url=http%3A%2F%2F<your-lan-ip>%3A8081" \
  com.pontistudios.hakumi.dev
```

If the build fails with "Build input files cannot be found" for a file under a local module, the
Pods project is stale. Run `pod install` in `apps/omiro/ios` (with `LANG` and `LC_ALL` set to
`en_US.UTF-8`) and build again.

## Validate a change

```bash
just mobile check
```

For a user-visible interaction also run its Maestro flow:

```bash
just mobile maestro apps/omiro/tests/flows/<flow>.yaml
```

That reuses the installed dev client with an isolated E2E Metro session, starts a scripted API
when needed (or reuses one already in scripted mode), and needs Java 17 and a booted simulator.
The evidence rules and the E2E login runbook are in [AGENTS.md](AGENTS.md).

The Argent pilot runs with `just mobile argent` or with a test path such as
`just mobile argent apps/omiro/tests/argent/sidebar-navigation.yaml`. It starts the same scripted
API and isolated Metro session, uses `test@hominem.localhost`, and needs a booted iOS simulator
with the development client installed. Set `STUDIO_SIM` to choose a simulator when more than one
is booted. The OTP helper reads the scripted mailbox locally. The current Argent tests cover
authentication, chat and note journeys, drawer navigation, Settings, Tasks navigation, and symptom
tracking. The remaining Maestro flows still run with `just mobile maestro`.

Changed native code or config? Also run
`APP_ENV=development pnpm exec expo prebuild --platform ios --no-install`, `pod install` in `ios/`,
and a generic simulator `xcodebuild` of both the `OmiroWatch` and `OmiroDev` schemes.

## Release

Omiro is built and shipped from the maintainer's machine, not the paid EAS cloud workflow:

```text
merge to main -> just mobile check -> build:prod:local -> submit:local -> TestFlight
```

From `apps/omiro`, on an up-to-date `main` with a clean tree (the build refuses to run with
uncommitted changes to tracked files, so the IPA always matches a commit):

```bash
pnpm eas:pull:prod      # refresh the gitignored .eas-prod.local
pnpm build:prod:local   # verify the production identity, write build/prod-local.ipa
pnpm submit:local       # re-check the identity, upload the IPA to App Store Connect
```

- The build needs Xcode, a signed-in `eas-cli`, and `.eas-prod.local` with
  `EXPO_PUBLIC_NEWRELIC_IOS_APP_TOKEN` and `NEWRELIC_USER_API_KEY` (the second only uploads source
  maps and dSYMs, which must upload for a TestFlight candidate so error stacks are readable).
- It runs `verify:release` first and stops unless the app resolves to `Omiro` with
  `com.pontistudios.hakumi` in production. EAS assigns the build number (`autoIncrement`).
- Apple processes the upload for 5 to 10 minutes. Then install from
  [TestFlight](https://appstoreconnect.apple.com/apps/6760221796/testflight/ios) and try a Time
  request on a real device before you announce it.
- `expo doctor` may warn about patch-level mismatches during the build. That doesn't stop it.
- `config/ios-signing.json` pins the Expo-managed distribution certificate fingerprint for the
  archive and IPA export. If the certificate rotates, update it there. Fastlane finds the current
  provisioning profile each build, so that ID isn't pinned.
- Don't use `.eas/workflows/production-release.yml` for a normal release (it builds on EAS). A
  JS-only hotfix with no native changes can use `just mobile update`, which does go through an EAS
  workflow.

The `omiro-release` skill has verification steps and recovery.

## Storybook

The native kit and the app's own screens render on the simulator at `hakumi-dev://storybook`. Start
Metro with `just mobile run` (or `pnpm --filter=@hominem/omiro storybook`), then:

```bash
xcrun simctl openurl booted "hakumi-dev://storybook"
```

The route is `app/storybook.tsx`. If the dev client shows its launcher, pick the local server first.
