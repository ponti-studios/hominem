#!/usr/bin/env bash
# A fingerprint of everything that changes the native dev client: dependencies, config and local
# native modules. When it differs from the one stored in the installed app, the app must be rebuilt.
set -euo pipefail
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$APP_DIR"
{
  cat package.json ../../pnpm-lock.yaml
  for file in app.config.* app.json; do [[ -f "$file" ]] && cat "$file"; done
  # Icons, splash and fonts are embedded into the native client by prebuild.
  for dir in modules plugins assets; do
    [[ -d "$dir" ]] || continue
    find "$dir" -type f \( -name '*.swift' -o -name '*.m' -o -name '*.h' -o -name '*.podspec' -o -name '*.json' -o -name '*.ts' -o -name '*.js' -o -name '*.png' -o -name '*.jpg' -o -name '*.ttf' -o -name '*.otf' \) -not -path '*/node_modules/*' | sort | xargs cat
  done
  # The shared Swift packages are attached to the Pods project during prebuild.
  if [[ -d ../../packages/hominem-swift ]]; then
    cat ../../packages/hominem-swift/Package.swift
    find ../../packages/hominem-swift/packages -type f \
      -not -path '*/.build/*' -not -path '*/.swiftpm/*' -not -name '.DS_Store' | sort | xargs cat
  fi
  # The local waveform binding owns the WaveformOrb pod and its Swift package attachment.
  if [[ -d ../../packages/waveform-react-native ]]; then
    find ../../packages/waveform-react-native -type f \
      -not -name '.DS_Store' | sort | xargs cat
  fi
  # The Watch target is generated from these sources and links thames-core.
  if [[ -d watch ]]; then
    find watch -type f -not -name '.DS_Store' | sort | xargs cat
  fi
  if [[ -d ../../packages/thames-core ]]; then
    find ../../packages/thames-core -type f \
      -not -path '*/.build/*' -not -path '*/.swiftpm/*' -not -name '.DS_Store' | sort | xargs cat
  fi
} | shasum -a 256 | cut -d' ' -f1
