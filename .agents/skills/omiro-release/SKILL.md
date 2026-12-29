---
name: omiro-release
description: >-
  Omiro's shipping adapter for the studio-wide ship-ios flow. Use when releasing Omiro to TestFlight or App Store Connect, or shipping a JS-only OTA. Lifecycle, authorization, and reporting live in ship-ios; this skill holds only what is Omiro-specific: identity, env, OTA, and troubleshooting.
---

# Omiro release (ship-ios adapter)

Omiro ships through the studio pipeline: `just testflight` from the hominem
root runs `scripts/ship-omiro.sh` (the worked `ship_build` / `ship_upload`
example) — local IPA then App Store Connect, no EAS cloud build.
Authorization, PR discipline, merge rules, and reporting live in `ship-ios`;
this file is only Omiro particulars.

## Commands

- Ship: `just testflight` from the hominem root (`--no-upload` dry run,
  `--skip-checks`, `--allow-branch`).
- OTA (JS-only): `just mobile update "<message>"` — starts the approval-gated
  EAS workflow on the production branch. Reaches only installs on a matching
  runtime version; native changes need a new binary.
- Manual fallback (same steps as the script): `pnpm eas:pull:prod`,
  `pnpm build:prod:local`, pause and confirm, `pnpm submit:local`.

## Omiro specifics

- **Identity:** `APP_ENV=production`, bundle `com.pontistudios.hakumi`, verified
  by `apps/omiro/scripts/verify-release-identity.mjs` before build and
  re-checked at submit. A wrong identity is a hard stop — never bypass the
  guard. Export `APP_ENV=production` before any local production `eas` command;
  ambient `.env.*.local` can silently select the dev app.
- **Environment:** `eas:pull:prod` refreshes gitignored `.eas-prod.local`
  (plain + sensitive variables). Keep `NEWRELIC_USER_API_KEY` in a sensitive
  EAS variable or local secret manager — never printed or committed.
  `EXPO_PUBLIC_NEWRELIC_IOS_APP_TOKEN` is the embedded mobile token used by the
  build plugin to upload dSYMs.
- **Build numbers:** marketing version is committed in `app.config.js`; EAS owns
  the iOS build-number increment. `apps/omiro/ios` is CNG-generated — never edit
  it; change config/plugins and regenerate.
- **Local by default:** the cloud `production-release.yml` is only for a
  deliberate EAS dashboard run; the GitHub `deploy-mobile` trigger was removed
  (its manual event could never pass its `workflow_run`-only condition). OTA
  updates still run through EAS Update.
- Operations/New Relic detail:
  [references/production-operations.md](references/production-operations.md).

## Troubleshooting

- **`expo doctor` patch-level mismatch**: build still completes; clean up later
  unless it is a native module you changed.
- **Wrong identity / `-19000`**: ambient `.env.*.local` selected the dev app.
  Export `APP_ENV=production` and trust the guard.
- **New Relic token missing locally**: `pnpm eas:pull:prod`, then rebuild. The
  wrapper checks both values before building.
- **Local module `ios`/`android` dirs ignored**: check `.easignore` too; keep
  top-level `/ios` and `/android` rules anchored so `modules/*/[ios|android]`
  stays included.
- **Submit/update pnpm mismatch**: repair the affected workflow job's Corepack
  hook; never loosen workspace supply-chain settings.
- **`eas submit --id` mentions the dev bundle ID**: harmless with a known
  artifact ID; keep `APP_ENV=production` exported.
