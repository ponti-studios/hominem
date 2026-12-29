---
name: run-omiro
description: Build, run, and screenshot the omiro Expo/React Native app on the iOS Simulator. Use when asked to run omiro, start the mobile app, launch it on the simulator, take a screenshot of the app UI, or verify a mobile change actually works.
---

# Run Omiro on the iOS Simulator

Omiro is an Expo (React Native) dev-client app. Humans use `just mobile run` /
`rebuild`. For unattended automation, `scripts/run-omiro.sh` wraps Expo/simulator
setup, background Metro, and simulator selection (see the script header for its
options). In a Claude Code session, the iOS Simulator tool can also attach a
live view, screenshot, and tap/type on a booted simulator; use the script for
build, Metro, and env setup it does not cover.

Paths are relative to the repo root. macOS + Xcode + an iOS Simulator runtime
are required; there is no Linux/headless path.

## Prerequisites

- Xcode with at least one iOS Simulator runtime (`xcrun simctl list devices available`).
- API reachable at `http://localhost:4040` (or your `EXPO_PUBLIC_API_BASE_URL`);
  check with `scripts/run-omiro.sh status`. Without it, data screens error; the
  app still boots.
- `pnpm install` at the repo root.

## Setup and run

```bash
D=scripts/run-omiro.sh
$D env                                    # copies .env.example -> .env.development.local if missing
$D build                                  # boot sim, expo run:ios, install, launch
$D metro                                  # idempotent background Metro; waits for :8081/status
$D launch                                 # terminate + relaunch, reconnects to Metro
$D screenshot /tmp/omiro.png
$D all                                    # env -> boot -> metro -> build -> launch -> screenshot
```

| command             | does                                                                     |
| ------------------- | ------------------------------------------------------------------------ |
| `env`               | writes/fixes `.env.development.local`                                    |
| `boot`              | boots a simulator if none is booted; prints UDID                         |
| `build`             | `expo run:ios`; falls back to manual `simctl install` if devicectl fails |
| `metro`             | starts `expo start --clear` in background; waits for `:8081/status`      |
| `launch`            | `simctl terminate` + `simctl launch` installed app                       |
| `screenshot [path]` | `simctl io screenshot` (default `/tmp/omiro-sim.png`)                    |
| `status`            | booted simulator, Metro status, API reachability                         |
| `all`               | env -> boot -> metro -> build -> launch -> screenshot                    |

Metro is disabled locally unless a production app token is configured (New
Relic). Metro log/pid: `/tmp/omiro-metro.log`, `/tmp/omiro-metro.pid`.

`build` is only needed once per native-project reset; JS-only changes need
`metro` + `launch`. After `launch`, wait ~5-10s before screenshotting — the JS
bundle needs a moment even with a warm cache.

Humans: `just mobile rebuild` (first run or native/config change), `just mobile
run` (everyday JS/TS), `just mobile check` (validation).

## Troubleshooting

- **Install Application not supported by this device / `expo run:ios --device
  "iPhone 17 Pro"` installs to a shutdown simulator** when duplicate names exist:
  `scripts/run-omiro.sh build` boots first and falls back to `simctl install` +
  `simctl launch` if `expo run:ios`'s install fails. Otherwise run
  `scripts/run-omiro.sh boot` before `build`.
- **`ZodError: Missing EXPO_PUBLIC_API_BASE_URL` repeats in Metro log, app stuck
  on splash**: run `scripts/run-omiro.sh env`, then restart Metro (`pkill -f
  "expo start"`, then `scripts/run-omiro.sh metro`) and `scripts/run-omiro.sh launch`.
  Metro caches env at startup, so an app relaunch alone is not enough.
- **Splash persists several seconds after `expo start --clear` launch**:
  Metro is bundling on first connect; poll or wait 5-10s before screenshotting.
