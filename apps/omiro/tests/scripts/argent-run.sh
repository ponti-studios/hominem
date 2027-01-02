#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
APP_ID="com.pontistudios.hakumi.dev"
API_URL="${EXPO_PUBLIC_API_BASE_URL:-http://localhost:4040}"
booted_udid="${STUDIO_SIM:-$(xcrun simctl list devices booted -j | jq -r '[.devices[][] | select(.state == "Booted") | .udid][0] // empty')}"
[[ -n "$booted_udid" ]] || { echo 'argent: no iOS simulator is booted' >&2; exit 1; }
xcrun simctl get_app_container "$booted_udid" "$APP_ID" app >/dev/null || { echo "argent: $APP_ID is not installed" >&2; exit 1; }
# Expo's floating tools button sits on top of the header's right-hand buttons and takes their taps.
xcrun simctl spawn "$booted_udid" defaults write "$APP_ID" EXDevMenuShowFloatingActionButton -bool false
status_json="$(curl --fail --silent --show-error --max-time 5 "$API_URL/api/status")"
[[ "$(jq -r '.providers.ai' <<<"$status_json")" == scripted && "$(jq -r '.providers.email' <<<"$status_json")" == scripted ]] || { echo 'argent: the API must use scripted AI and email providers' >&2; exit 1; }
[[ $# -gt 0 ]] || set -- "$APP_DIR/tests/argent"
cd "$APP_DIR"
for flow in "$@"; do
  if [[ -d "$flow" ]]; then
    while IFS= read -r -d '' test_file; do
      pnpm exec argent e2e check "$test_file" --var "METRO_URL=$OMIRO_MAESTRO_METRO_URL_ENCODED"
    done < <(find "$flow" -name '*.yaml' ! -name suite.config.yaml -print0)
  else
    pnpm exec argent e2e check "$flow" --var "METRO_URL=$OMIRO_MAESTRO_METRO_URL_ENCODED"
  fi
  pnpm exec argent e2e run "$flow" --device "$booted_udid" --var "METRO_URL=$OMIRO_MAESTRO_METRO_URL_ENCODED" --output /tmp/omiro-argent-tests
done
