#!/usr/bin/env bash
# Builds and opens the CI dashboard. `swift ci-dashboard.swift` can't run it: the interpreter
# fails to link SwiftUI's availability checks, so it gets compiled first.
set -euo pipefail
source_file="$(cd "$(dirname "$0")" && pwd)/ci-dashboard.swift"
# The app switcher shows the binary's file name.
binary="${TMPDIR:-/tmp}/Hominem CI"
swiftc -o "$binary" "$source_file"
exec "$binary" "$@"
