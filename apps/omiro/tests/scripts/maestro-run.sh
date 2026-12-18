#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
TESTS_DIR="$APP_DIR/tests"
APP_ID="${APP_ID:-com.pontistudios.hakumi.dev}"
API_URL="${EXPO_PUBLIC_API_BASE_URL:-http://localhost:4040}"
METRO_URL_ENCODED="${OMIRO_MAESTRO_METRO_URL_ENCODED:-}"

export PATH="$HOME/.maestro/bin:/opt/homebrew/opt/openjdk@17/bin:$PATH"
export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@17}"
export MAESTRO_CLI_NO_ANALYTICS=true
export MAESTRO_DISABLE_UPDATE_CHECK=true

fail() {
  echo "maestro preflight: $*" >&2
  exit 1
}

command -v maestro >/dev/null || fail 'maestro is not installed at ~/.maestro/bin/maestro'
command -v java >/dev/null || fail 'Java 17 is required by Maestro'
java_version="$(java -version 2>&1 | head -n 1)"
[[ "$java_version" == *'17.'* ]] || fail "Java 17 is required; found $java_version"

booted_udid="${STUDIO_SIM:-$(xcrun simctl list devices booted -j | jq -r '.devices | to_entries[] | .value[] | select(.state == "Booted") | .udid' | head -n 1)}"
export STUDIO_SIM="$booted_udid"
[[ -n "$booted_udid" ]] || fail 'no iOS simulator is booted'
xcrun simctl get_app_container "$booted_udid" "$APP_ID" app >/dev/null 2>&1 || fail "$APP_ID is not installed on the booted simulator"

xcrun simctl spawn "$booted_udid" defaults write "$APP_ID" EXDevMenuShowFloatingActionButton -bool NO

status_json="$(curl --fail --silent --show-error --max-time 5 "$API_URL/api/status")" ||
  fail "API is not reachable at $API_URL"

ai_provider="$(jq -r '.providers.ai // empty' <<<"$status_json")"
email_provider="$(jq -r '.providers.email // empty' <<<"$status_json")"
if [[ "$ai_provider" != 'scripted' || "$email_provider" != 'scripted' ]]; then
  fail "API at $API_URL is not fully scripted (ai=${ai_provider:-unknown}, email=${email_provider:-unknown}). Start the API with USE_SCRIPTED_AI=true and ENV=scripted (services/api/.env.scripted sets both) before running this suite."
fi

if [[ -z "$METRO_URL_ENCODED" ]]; then
  simulator_interface="$(route -n get default 2>/dev/null | awk '$1 == "interface:" { print $2; exit }')"
  simulator_host="${OMIRO_MAESTRO_SIMULATOR_HOST:-}"
  if [[ -z "$simulator_host" && -n "$simulator_interface" ]]; then
    simulator_host="$(ipconfig getifaddr "$simulator_interface" 2>/dev/null || true)"
  fi
  [[ -n "$simulator_host" ]] || fail 'Could not determine the Mac LAN address for the iOS simulator'
  METRO_URL_ENCODED="http%3A%2F%2F${simulator_host}%3A8082"
fi

pkill -f 'maestro\.cli\.AppKt test' 2>/dev/null || true
pkill -f 'test-without-building' 2>/dev/null || true
pkill -f 'maestro-driver-iosUITests-Runner' 2>/dev/null || true
sleep 1

reset_keyboard_service() {
  local pid
  pid="$(xcrun simctl spawn "$booted_udid" launchctl list | awk '$3 == "com.apple.InputUI" { print $1 }')"
  if [[ "$pid" =~ ^[0-9]+$ ]]; then
    kill "$pid" 2>/dev/null || true
  fi
}

"$SCRIPT_DIR/maestro-auth.sh"

if [[ $# -eq 0 ]]; then
  set -- "$TESTS_DIR"
fi

source "$SCRIPT_DIR/maestro-crash-retry.sh"
run_flows_surviving_driver_crashes "$@"
