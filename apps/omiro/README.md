# Omiro

The mobile app is an Expo app that targets iOS only.

The current feature map, architecture, and Thames migration state live in
[`docs/README.md`](docs/README.md). Product and mobile behavior is also
documented in code: see the header comments in `components/tasks/task-time.ts`,
`components/time/use-planner.ts` and `components/composer/useComposerController.ts`.
Release operations are in the [`omiro-release` skill](../../.agents/skills/omiro-release/SKILL.md).

## Quick Start

```bash
pnpm install
just mobile rebuild
```

`rebuild` generates the iOS project, builds and installs the development
client, and launches it. After that, the normal JavaScript/TypeScript loop is:

```bash
just mobile run
```

Use `rebuild` again only after changing native dependencies, Expo config,
config plugins, permissions, entitlements, or local native modules. The
generated `apps/omiro/ios` directory is not a source tree.

## API configuration

`EXPO_PUBLIC_API_BASE_URL` is the sole API address used by the app. Set it in
`.env.development.local`: use `http://localhost:4040` for the iOS Simulator,
or a reachable LAN/tunnel URL for a physical device. Production builds receive
the value from the EAS production environment.

### Develop on the simulator

Do day-to-day work, including voice, on the iOS Simulator. It reaches everything on
`localhost`, so none of the LAN problems below can happen. Use a physical iPhone only to
check things the simulator can't do (real speech recognition, real mic and speaker
hardware).

**Run one API at a time.** Two APIs on one machine (a scripted one for E2E and a real one
for manual testing) mean two databases, two sets of sessions and two addresses to keep
straight. Before starting one, stop the rest (`ps -ef | grep "tsx.*watch"`), and keep it
on the default port 4040.

Check which kind is running before you debug anything that depends on the AI:

```bash
curl -s http://localhost:4040/api/status   # providers.ai: scripted or openrouter
```

- **`scripted`** (`ENV=scripted`, `USE_SCRIPTED_AI=true`, from `.env.scripted`) gives
  canned replies and makes no real calls. Speech does not work in it: the text-to-speech
  step calls OpenRouter with a fake key, fails, and the API quietly falls back to a
  text-only reply. "Nothing is spoken" on a scripted API is expected, not a bug.
- **`openrouter`** makes real calls (a few cents per turn) and needs the real
  `OPENROUTER_API_KEY` from `services/api/.env`.

For manual testing you want the scripted setup's infrastructure (its database
`hominem_e2e`, its secrets, so your login and account carry over) with real AI on top.
A migration you add must be applied to `hominem_e2e` too, or the API fails on the new columns
(for example `column "external_id" ... does not exist`). Run `just db migrate` with
`DATABASE_URL` pointing at it.

This builds that environment from the repository root:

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

The API runs under `tsx watch`, so it reloads on save. You can't tell from the running
child process (its command line has no `watch`); look at its parent.

Point the app at it. The app reads its address from `.env.development.local`, and **that
file wins over a variable set on the command line**, so edit the file:

```bash
# apps/omiro/.env.development.local (gitignored)
EXPO_PUBLIC_API_BASE_URL=http://localhost:4040
EXPO_PUBLIC_DEV_VOICE_TRANSCRIPT="What is a good way to learn to play the guitar?"
```

Start Metro with `--clear` after changing the file (its transform cache can keep old
values), and open the app from the simulator's dev launcher.

### Voice on the simulator

The simulator has no speech recognizer, so a recording can never be transcribed on it
(`RECOGNIZER_UNAVAILABLE`). In a development build only, setting
`EXPO_PUBLIC_DEV_VOICE_TRANSCRIPT` makes that one failure return the set text, as if it had
been heard. It never applies on a device, to any other failure, or outside development.

Everything else is real: recording, sending, the AI reply, the speech, playback. To drive
a spoken turn without a microphone, make a speech file and feed it to the simulator while
it is listening (Argent's `audio-input` tool does this):

```bash
say -o q.aiff "What is a good way to learn to play the guitar?"
afconvert -f WAVE -d LEI16@16000 -c 1 q.aiff q.wav
```

Tap the green button, play `q.wav` into the simulator, tap stop. The dock goes
Listening, Thinking, then your message appears, the reply streams and is spoken
("Speaking…"). The audio plays through your Mac's speakers.

`[voice-timing] turn` in the Metro log breaks one spoken turn into steps (transcribe, send,
first words, reply ready, audio starts), which is where to look when it feels slow.

### Measuring voice latency without the app

Two scripts in `services/api` time a spoken reply with no app, simulator or phone. They spend
real money (a few cents a run) and need `ffprobe`.

```bash
cd services/api
pnpm bench-voice        # the model and speech calls only, straight at OpenRouter with the key in .env
eval "$(pnpm --silent e2e:setup 2>/dev/null | grep 'export ')"   # once, signs in the test account
pnpm bench-voice-api    # the real chat API on :4040, the same request the phone sends
```

Pick lengths and repeats with `BENCH_LENGTHS=brief,standard,deep BENCH_RUNS=3`, and the question
with `BENCH_PROMPT`. `bench-voice-api` reports when the first words, the first clip and the last
clip arrive, how much silence a listener would hear between clips, and how much speaking adds to
a text-only turn. If those first words arrive in one burst at the end, something is holding the
stream back (that is how the engine bug was found).

A spoken reply is cut into sentences and each is turned into speech while the model is still
writing, so the voice starts about a second and a half in whatever the reply length.

### Debug build on a physical iPhone

Only for what the simulator can't check. The phone needs Metro and the API on your Mac's
LAN address, and that brings problems the simulator never has:

- **Sign-in says `Invalid origin`.** Sign-in opens the API's hosted login page in a browser
  sheet, so the browser sends the address it reached the API at (your LAN address) as the
  request's origin, and Better Auth only trusts the configured URLs. Start the API with
  `ENV=scripted` and `MAESTRO_API_ORIGIN=http://<your-lan-ip>:4040`.
- **Replies are never spoken.** The API stores audio in MinIO and signs every file URL it
  returns using `R2_ENDPOINT`, which is `localhost` in the scripted env, and on the phone
  `localhost` is the phone itself. Set `R2_ENDPOINT` (and `R2_PUBLIC_URL`) to
  `http://<your-lan-ip>:9000`.
- **The mic records nothing** while the phone is attached to Device Hub or to Argent's
  on-device test runner (`xcodebuild test-without-build`): a tiny recording and CoreAudio
  error `2003334207`. Stop the runner and disconnect Device Hub.

Set `EXPO_PUBLIC_API_BASE_URL=http://<your-lan-ip>:4040` in `.env.development.local`. When
`just mobile rebuild` or `expo run:ios --device` cannot build for the phone (for example
Expo fails with "Device Hub or Simulator is installed but is identified as
'com.apple.dt.Xcode'"), build and install by hand from `apps/omiro/ios`:

HealthKit is an entitlement, so the provisioning profile must include it. Sign in to Xcode with
the team's Apple ID first (Settings, Accounts). If the build fails with "Provisioning profile
doesn't include the HealthKit capability", open `OmiroDev.xcworkspace`, select the phone, and run
once from Xcode so it regenerates the profile; headless builds only refresh it with
`-allowProvisioningUpdates`.

```bash
xcodebuild -workspace OmiroDev.xcworkspace -scheme OmiroDev -configuration Debug \
  -destination 'id=<phone-udid>' -derivedDataPath build/device \
  -allowProvisioningUpdates build
xcrun devicectl device install app --device <phone-name> \
  build/device/Build/Products/Debug-iphoneos/OmiroDev.app
```

Then open the app straight at Metro, since the dev client's own picker often finds no
servers:

```bash
xcrun devicectl device process launch --device <phone-name> --terminate-existing \
  --payload-url "hakumi-dev://expo-development-client/?url=http%3A%2F%2F<your-lan-ip>%3A8081" \
  com.pontistudios.hakumi.dev
```

If the build fails with "Build input files cannot be found" for a file under
a local module (`modules/voice-transcriber`, `modules/omiro-health`, and so on), the Pods project is stale. Run `pod install` in
`apps/omiro/ios` (with `LANG` and `LC_ALL` set to `en_US.UTF-8`) and build again.

## Validate a change

Run the focused CI-equivalent lane before pushing:

```bash
just mobile check
```

For a user-visible interaction, run its Maestro flow. This command reuses the
installed development client but owns an isolated E2E Metro session so
test-only behavior cannot be missing or stale:

```bash
just mobile maestro apps/omiro/tests/flows/<flow>.yaml
```

The runner starts a scripted local API when needed and reuses one that is
already running in scripted mode.

Maestro also requires Java 17 and a booted iOS Simulator. See [AGENTS.md](AGENTS.md)
for the evidence harness details.

## Release

### Install the current branch on a physical iPhone

To build the current checkout and install it directly on a connected iPhone,
run this from the repository root or `apps/omiro`:

```bash
pnpm --filter @hominem/omiro build:install:device
```

The script discovers available physical iPhones automatically. If more than
one is available, it asks which one to use. It builds the `OmiroDev` app in
Release configuration, keeps the dev app identity separate from TestFlight,
and bundles the production API endpoint from the gitignored
`apps/omiro/.eas-prod.local`. It includes uncommitted changes from the current
branch and does not submit anything to App Store Connect.

Keep the phone unlocked while it runs. It needs Xcode, CocoaPods and pnpm on
your `PATH`, and the phone must trust this Mac with Developer Mode on. The
script forces a UTF-8 locale (CocoaPods crashes without one). If the install
works but the app doesn't open, the phone was probably locked, so unlock it and
open the app by hand.

Omiro is built and shipped from the maintainer's machine, not through the paid
EAS cloud workflow. The production binary goes out like this:

```text
merge to main -> just mobile check -> build:prod:local -> submit:local -> TestFlight
```

Run it from `apps/omiro` on an up-to-date `main` with a clean working tree (the build
script refuses to run with uncommitted changes to tracked files, so the IPA always
corresponds to a commit):

```bash
pnpm eas:pull:prod      # refreshes the gitignored .eas-prod.local
pnpm build:prod:local   # verifies the production identity, writes build/prod-local.ipa
pnpm submit:local       # re-checks the identity, uploads that IPA to App Store Connect
```

- The build needs Xcode, a signed-in `eas-cli`, and `.eas-prod.local` with
  `EXPO_PUBLIC_NEWRELIC_IOS_APP_TOKEN` and `NEWRELIC_USER_API_KEY`. The first is the
  New Relic iOS application token; the second is used only to upload source maps
  and dSYMs. It runs `verify:release` first and stops unless the app resolves to `Omiro` with
  `com.pontistudios.hakumi` in production.
- `eas build --local` compiles the IPA on this machine. `eas submit --path`
  uploads it to App Store Connect; EAS assigns the build number (`autoIncrement`).
- Apple processes the upload for 5-10 minutes and emails when it is ready in
  [TestFlight](https://appstoreconnect.apple.com/apps/6760221796/testflight/ios).
  Install it and exercise a Time request on a real device before announcing it.
- New Relic source maps and dSYMs must upload for a TestFlight candidate so
  mobile error stacks are readable.
- `expo doctor` runs during the build and may warn about patch-level package
  mismatches. That does not stop the build.
- `config/ios-signing.json` pins the fingerprint of the Expo-managed
  distribution certificate for both the archive and IPA export. If that
  certificate is rotated, update the fingerprint there to match the new
  Expo credential. Fastlane discovers the current provisioning profile during
  each build; its ID does not need to be pinned.

Do not use `.eas/workflows/production-release.yml` for a normal release; it
runs the build on EAS. It remains available for a deliberate EAS dashboard
run; the broken GitHub trigger was removed. A JavaScript-only hotfix that does
not change native dependencies or config can use an OTA update, which does go
through an EAS workflow, so check the cost first:

```bash
just mobile update "<message>"
```

The `omiro-release` skill has the full operational runbook, including
verification steps and recovery.

## Useful commands

| Need                                                       | Run                                       |
| ---------------------------------------------------------- | ----------------------------------------- |
| First run or native/config change                          | `just mobile rebuild`                     |
| Everyday JS/TS development                                 | `just mobile run`                         |
| Format, lint, build API types, typecheck, test, and export | `just mobile check`                       |
| Run Maestro evidence                                       | `just mobile maestro [flow-or-directory]` |
| Build the production IPA locally                           | `pnpm build:prod:local` (in `apps/omiro`) |
| Upload that IPA to TestFlight                              | `pnpm submit:local` (in `apps/omiro`)     |
| Publish an approved JS-only OTA (EAS workflow)             | `just mobile update "<message>"`          |

## Testing

Use the canonical `just mobile maestro` runner for iOS simulator evidence. It
starts the installed development client in E2E mode, checks Java 17 and
simulator prerequisites, authenticates the test app, and runs the requested
flows. Individual flows assume that authenticated baseline.

User-visible interaction changes require Maestro evidence and visual inspection
of each changed acceptance state. Type checks and unit tests supplement, but do
not replace, that evidence. See [AGENTS.md](AGENTS.md) for the simulator,
Maestro, and E2E authentication runbook.
