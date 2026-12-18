#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SUBFLOWS_DIR="$(cd "$SCRIPT_DIR/../subflows" && pwd)"
TESTS_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

export PATH="$HOME/.maestro/bin:/opt/homebrew/opt/openjdk@17/bin:$PATH"
export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@17}"
export MAESTRO_CLI_NO_ANALYTICS=true
export MAESTRO_DISABLE_UPDATE_CHECK=true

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
