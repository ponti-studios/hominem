#!/usr/bin/env bash
# Two-phase E2E login for the Omiro Maestro suite.
#
# Why two phases: the OTP is generated server-side when the app taps "send",
# and OTPs are never served over HTTP (by design). Maestro's JS sandbox has
# no filesystem access, so the only way a code enters a flow is `-e OTP=...`
# injected from this shell — which can read the scripted mailbox file that
# the dev API appends captures to (scripted capture is the local-dev default).
#
# Phase 1 runs auth-send-otp.yaml (email -> send -> OTP screen, app stays
# put), this script polls the mailbox for the fresh code, phase 2 runs
# auth-verify-otp.yaml (type code -> verify -> inbox). Phase 2 must NOT
# re-send: a fresh send invalidates the captured code.
#
# Prerequisites: local dev API (scripted capture is the default; explicit
# ENV=scripted enables it explicitly), app installed on the booted
# simulator. The wrapper force-resets the app to a clean signed-out state
# first (terminate + wipe Documents/mmkv + clear keychain) so a stale
# query cache or resume target can't strand the login on a 404'd detail
# screen. No manual log-out needed.
#
# Usage: ./maestro-auth.sh [email]   (default: e2e@test.hakumi.io)
# Env:   E2E_USER_EMAIL, HOMINEM_SCRIPTED_MAILBOX (same default as the API)
#        APP_ID (default: com.pontistudios.hakumi.dev)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SUBFLOWS_DIR="$(cd "$SCRIPT_DIR/../subflows" && pwd)"
TESTS_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

export PATH="$HOME/.maestro/bin:/opt/homebrew/opt/openjdk@17/bin:$PATH"
export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@17}"
export MAESTRO_CLI_NO_ANALYTICS=true
export MAESTRO_DISABLE_UPDATE_CHECK=true

# STUDIO_SIM pins the target simulator (Omiro's dedicated sim); unset keeps
# the historical any-booted-simulator behavior.
SIM_UDID="${STUDIO_SIM:-booted}"
UDID_FLAG=""
[[ -n "${STUDIO_SIM:-}" ]] && UDID_FLAG="--udid $STUDIO_SIM"

EMAIL="${1:-${E2E_USER_EMAIL:-e2e@test.hakumi.io}}"
MAILBOX="${HOMINEM_SCRIPTED_MAILBOX:-$HOME/.hominem/scripted-mailbox.jsonl}"
APP_ID="${APP_ID:-com.pontistudios.hakumi.dev}"
METRO_URL_ENCODED="${OMIRO_MAESTRO_METRO_URL_ENCODED:-}"
if [ -z "$METRO_URL_ENCODED" ]; then
  SIMULATOR_INTERFACE="$(route -n get default 2>/dev/null | awk '$1 == "interface:" { print $2; exit }')"
  SIMULATOR_HOST="${OMIRO_MAESTRO_SIMULATOR_HOST:-}"
  if [ -z "$SIMULATOR_HOST" ] && [ -n "$SIMULATOR_INTERFACE" ]; then
    SIMULATOR_HOST="$(ipconfig getifaddr "$SIMULATOR_INTERFACE" 2>/dev/null || true)"
  fi
  [ -n "$SIMULATOR_HOST" ] || { echo "Could not determine the Mac LAN address for the iOS simulator" >&2; exit 1; }
  METRO_URL_ENCODED="http%3A%2F%2F${SIMULATOR_HOST}%3A8082"
fi

command -v maestro >/dev/null || { echo "maestro not found (expected at ~/.maestro/bin/maestro)" >&2; exit 1; }
command -v jq >/dev/null || { echo "jq not found" >&2; exit 1; }

# Keep direct use of this documented bootstrap safe too. The canonical runner
# performs the same cleanup before its broader preflight. Only test runs, so a
# connected `maestro mcp` server survives.
pkill -f 'maestro\.cli\.AppKt test' 2>/dev/null || true
pkill -f "test-without-building" 2>/dev/null || true
pkill -f "maestro-driver-iosUITests-Runner" 2>/dev/null || true
sleep 1

read_otp() {
  [ -f "$MAILBOX" ] || return 0
  jq -R -r --arg email "$EMAIL" \
    'fromjson? | select(.to == $email and (.otp | type) == "string") | "\(.capturedAt) \(.otp)"' \
    "$MAILBOX" 2>/dev/null | sort | tail -n 1 | awk '{print $2}'
}

echo "== reset: wiping persisted app state (mmkv) + keychain =="
xcrun simctl terminate "$SIM_UDID" "$APP_ID" 2>/dev/null || true
APP_DATA="$(xcrun simctl get_app_container "$SIM_UDID" "$APP_ID" data 2>/dev/null || true)"
if [ -n "$APP_DATA" ] && [ -d "$APP_DATA/Documents/mmkv" ]; then
  rm -rf "$APP_DATA/Documents/mmkv"
fi
maestro $UDID_FLAG test --config "$TESTS_DIR/config.yaml" -e "METRO_URL=$METRO_URL_ENCODED" "$SUBFLOWS_DIR/reset-app-state.yaml"

echo "== phase 1: requesting OTP for $EMAIL (fresh signed-out state) =="
# Snapshot the mailbox BEFORE the send: the capture is near-instant, so
# reading "before" after phase 1 would already include the new code and the
# poll below would never find a *different* one.
before="$(read_otp)"
maestro $UDID_FLAG test --config "$TESTS_DIR/config.yaml" -e "E2E_USER_EMAIL=$EMAIL" "$SUBFLOWS_DIR/auth-send-otp.yaml"
otp=""
deadline=$(( $(date +%s) + 60 ))
while [ -z "$otp" ] && [ "$(date +%s)" -lt "$deadline" ]; do
  candidate="$(read_otp)"
  if [ -n "$candidate" ] && [ "$candidate" != "$before" ]; then
    otp="$candidate"
  else
    sleep 1
  fi
done
if [ -z "$otp" ]; then
  echo "no NEW OTP for $EMAIL in $MAILBOX after phase 1." >&2
  echo "Local email capture may be disabled, or the auth screen did not load." >&2
  exit 1
fi

echo "== phase 2: verifying OTP (code masked, never printed) =="
maestro $UDID_FLAG test --config "$TESTS_DIR/config.yaml" -e "E2E_USER_EMAIL=$EMAIL" -e "OTP=$otp" "$SUBFLOWS_DIR/auth-verify-otp.yaml"
maestro $UDID_FLAG test --config "$TESTS_DIR/config.yaml" "$SUBFLOWS_DIR/assert-authenticated.yaml"
echo "authenticated as $EMAIL"
