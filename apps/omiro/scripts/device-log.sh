#!/bin/bash
# Launches Omiro on the phone with its console attached and prints the lines that match a pattern
# (default: Omiro's NSLog lines, without Sentry noise). Use it to check what the app does on
# the real device: run it, do the thing on the phone, press Ctrl-C.
#   scripts/device-log.sh                      # everything except Sentry
#   scripts/device-log.sh 'EngineRecorder'     # only lines containing this
# The build must already be installed (scripts/deploy-device.sh --install).
set -euo pipefail
PATTERN="${1:-}"
xcrun devicectl device process launch --device ponti.phone --terminate-existing --console com.pontistudios.hakumi 2>&1 \
  | grep --line-buffered -v "Sentry" \
  | { if [ -n "$PATTERN" ]; then grep --line-buffered -E "$PATTERN"; else cat; fi; }
