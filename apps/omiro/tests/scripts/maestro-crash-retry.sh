
MAESTRO_CRASH_RETRIES="${MAESTRO_CRASH_RETRIES:-2}"
export MAESTRO_DRIVER_STARTUP_TIMEOUT="${MAESTRO_DRIVER_STARTUP_TIMEOUT:-180000}"

flow_lost_driver() {
  grep -qE 'DeviceUnreachableException|XCUITestServerError\$Unreachable' "$1/logs/maestro.log" 2>/dev/null ||
    jq -e 'any(.[]; .metadata.status == "RUNNING")' "$1/commands.json" >/dev/null 2>&1
}

flow_failed() {
  jq -e 'any(.[]; .metadata.status == "FAILED")' "$1/commands.json" >/dev/null 2>&1
}

run_flows_surviving_driver_crashes() {
  local output_root attempt=0 status flow_dir name path
  local own_failures=()
  local targets=("$@")
  output_root="/tmp/omiro-maestro-tests/run-$(date +%Y-%m-%d_%H%M%S)-$$"

  while true; do
    reset_keyboard_service
    status=0
    maestro --udid "$booted_udid" test --config "$TESTS_DIR/config.yaml" \
      --test-output-dir "$output_root/attempt-$attempt" \
      -e "METRO_URL=$METRO_URL_ENCODED" "${targets[@]}" || status=$?
    [[ "$status" -eq 0 ]] && break

    local lost=()
    local started=0
    while read -r flow_dir; do
      flow_dir="$(dirname "$flow_dir")"
      started=1
      name="$(basename "$flow_dir")"
      if flow_lost_driver "$flow_dir"; then
        path="$(find "$TESTS_DIR/flows" "$TESTS_DIR/e2e" -name "$name.yaml" | head -n 1)"
        [[ -n "$path" ]] && lost+=("$path")
      elif flow_failed "$flow_dir"; then
        own_failures+=("$name")
      fi
    done < <(find "$output_root/attempt-$attempt" -name commands.json 2>/dev/null)

    [[ "$started" -eq 1 ]] || lost=("${targets[@]}")

    [[ "${#lost[@]}" -gt 0 ]] || break
    if [[ "$attempt" -ge "$MAESTRO_CRASH_RETRIES" ]]; then
      echo "maestro: the driver still failed after $attempt reruns" >&2
      break
    fi

    attempt=$((attempt + 1))
    echo "maestro: the driver let us down; rerunning ${#lost[@]} target(s) on a fresh driver (rerun $attempt of $MAESTRO_CRASH_RETRIES)" >&2
    targets=("${lost[@]}")
  done

  echo "maestro: artifacts in $output_root" >&2
  if [[ "${#own_failures[@]}" -gt 0 ]]; then
    echo "maestro: failed on their own: ${own_failures[*]}" >&2
    return 1
  fi
  return "$status"
}
