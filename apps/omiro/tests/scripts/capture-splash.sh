#!/usr/bin/env bash
# Captures a fresh launch of Omiro's native splash and overlay with native and
# JS logs and timed screenshots. Usage: capture-splash.sh <sim-udid> <output-dir>
set -euo pipefail

UDID="${1:?usage: capture-splash.sh <sim-udid> <output-dir>}"
OUT_DIR="${2:?usage: capture-splash.sh <sim-udid> <output-dir>}"
APP_ID="${APP_ID:-com.pontistudios.hakumi.dev}"

mkdir -p "$OUT_DIR"
xcrun simctl terminate "$UDID" "$APP_ID" 2>/dev/null || true
sleep 1

# Launch by bundle id; the dev client reopens its last Metro URL. Keep the
# console stream and native unified log around the reply for the startup check.
{
  echo "== launch $(date -u +%FT%TZ) udid=$UDID =="
  xcrun simctl launch --terminate-running-process --console-pty "$UDID" "$APP_ID"
} >"$OUT_DIR/splash-launch-console.log" 2>&1 &
LAUNCH_PID=$!

for delay in 0.2 0.5 0.5 0.8 1.0 1.5; do
  sleep "$delay"
  # The sleeps are cumulative by design; timestamps in filenames record actual elapsed time.
  xcrun simctl io "$UDID" screenshot "$OUT_DIR/splash-$(date +%s%3N).png" >/dev/null 2>&1 || true
done

kill "$LAUNCH_PID" 2>/dev/null || true
wait "$LAUNCH_PID" 2>/dev/null || true
