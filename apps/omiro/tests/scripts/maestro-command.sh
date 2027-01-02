#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
REPO_DIR="$(cd "$APP_DIR/../.." && pwd)"
API_LOG="/tmp/omiro-e2e-api.log"
API_URL="${EXPO_PUBLIC_API_BASE_URL:-http://localhost:4040}"
METRO_LOG="/tmp/omiro-e2e-metro.log"
METRO_PORT=8082

fail() { echo "maestro setup: $*" >&2; exit 1; }

simulator_interface="$(route -n get default 2>/dev/null | awk '$1 == "interface:" { print $2; exit }')"
simulator_host="${OMIRO_MAESTRO_SIMULATOR_HOST:-}"
if [[ -z "$simulator_host" && -n "$simulator_interface" ]]; then
  simulator_host="$(ipconfig getifaddr "$simulator_interface" 2>/dev/null || true)"
fi
[[ -n "$simulator_host" ]] || fail 'Could not determine the Mac LAN address for the iOS simulator'
export OMIRO_MAESTRO_METRO_URL_ENCODED="http%3A%2F%2F${simulator_host}%3A${METRO_PORT}"

simulator_api_url="$API_URL"
if [[ "$API_URL" == 'http://localhost:4040' || "$API_URL" == 'http://127.0.0.1:4040' ]]; then
  simulator_api_url="http://${simulator_host}:4040"
fi

stop_process_tree() {
  local pid="$1"
  local child
  while read -r child; do
    [[ -n "$child" ]] && stop_process_tree "$child"
  done < <(pgrep -P "$pid" 2>/dev/null || true)
  kill "$pid" 2>/dev/null || true
}

api_pid=''
metro_pid=''
env_file="$APP_DIR/.env.development.local"
env_file_backup="$(mktemp /tmp/omiro-env-backup.XXXXXX)"
env_file_existed=false
if [[ -f "$env_file" ]]; then
  cp -p "$env_file" "$env_file_backup"
  env_file_existed=true
fi

cleanup() {
  [[ -n "$metro_pid" ]] && stop_process_tree "$metro_pid"
  [[ -n "$api_pid" ]] && stop_process_tree "$api_pid"
  if [[ "$env_file_existed" == true ]]; then
    cp -p "$env_file_backup" "$env_file"
  else
    rm -f "$env_file"
  fi
  rm -f "$env_file_backup"
  return 0
}
trap cleanup EXIT

[[ "${1:-}" == '--' ]] && shift
flow_args=()
for argument in "$@"; do
  if [[ -e "$REPO_DIR/$argument" ]]; then
    flow_args+=("$REPO_DIR/$argument")
  else
    flow_args+=("$argument")
  fi
done

if ! curl --silent --fail --max-time 2 "$API_URL/api/status" >/dev/null 2>&1; then
  [[ "$API_URL" == 'http://localhost:4040' ]] || fail "API is not reachable at $API_URL"
  cd "$REPO_DIR"
  (
    set -a
    source services/api/.env.scripted
    set +a
    export MAESTRO_API_ORIGIN="$simulator_api_url"
    exec pnpm --filter @hominem/api dev:app
  ) >"$API_LOG" 2>&1 &
  api_pid=$!
  for _ in {1..60}; do
    curl --silent --fail --max-time 2 "$API_URL/api/status" >/dev/null 2>&1 && break
    kill -0 "$api_pid" 2>/dev/null || fail "scripted API exited; see $API_LOG"
    sleep 1
  done
  curl --silent --fail --max-time 2 "$API_URL/api/status" >/dev/null 2>&1 ||
    fail "scripted API did not become ready; see $API_LOG"
fi

cd "$APP_DIR"
env_file_tmp="$(mktemp "$APP_DIR/.env.development.local.XXXXXX")"
if [[ -f "$env_file" ]]; then
  awk -v value="$simulator_api_url" '
    BEGIN { found = 0 }
    /^EXPO_PUBLIC_API_BASE_URL=/ {
      print "EXPO_PUBLIC_API_BASE_URL=" value
      found = 1
      next
    }
    { print }
    END { if (!found) print "EXPO_PUBLIC_API_BASE_URL=" value }
  ' "$env_file" >"$env_file_tmp"
else
  printf 'EXPO_PUBLIC_API_BASE_URL=%s\n' "$simulator_api_url" >"$env_file_tmp"
fi
if [[ "$env_file_existed" == true ]]; then
  chmod "$(stat -f '%Lp' "$env_file")" "$env_file_tmp"
fi
mv "$env_file_tmp" "$env_file"

EXPO_NO_DOTENV=1 EXPO_PUBLIC_API_BASE_URL="$simulator_api_url" APP_ENV=e2e pnpm exec expo start --dev-client --clear --port "$METRO_PORT" --host lan >"$METRO_LOG" 2>&1 &
metro_pid=$!

# The Argent flows sign in as a different account from the Maestro ones.
[[ "${OMIRO_E2E_RUNNER:-maestro}" == argent ]] && export E2E_TEST_EMAIL=test@hominem.localhost
EXPO_PUBLIC_API_BASE_URL="$simulator_api_url" "$SCRIPT_DIR/seed.sh" ||
  echo 'seed failed; flows that need data may not find any' >&2

for _ in {1..60}; do
  if curl --silent --fail "http://localhost:$METRO_PORT/status" 2>/dev/null | grep -q running; then
    bundle_url="$(curl --silent -H 'expo-platform: ios' -H 'accept: application/expo+json' "http://localhost:$METRO_PORT" | jq -r '.launchAsset.url // empty')"
    [[ -n "$bundle_url" ]] && curl --silent --max-time 420 -o /dev/null "$bundle_url" || echo 'bundle warm-up skipped' >&2
    if [[ "${OMIRO_E2E_RUNNER:-maestro}" == argent ]]; then
      EXPO_PUBLIC_API_BASE_URL="$simulator_api_url" "$SCRIPT_DIR/argent-run.sh" "${flow_args[@]}"
    else
      EXPO_PUBLIC_API_BASE_URL="$simulator_api_url" "$SCRIPT_DIR/maestro-run.sh" "${flow_args[@]}"
    fi
    exit
  fi
  kill -0 "$metro_pid" 2>/dev/null || fail "Metro exited; see $METRO_LOG"
  sleep 1
done

fail "Metro did not become ready; see $METRO_LOG"
