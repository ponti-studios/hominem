# Migrated from Thames on the 2027-01-01 rip-up. Retarget periphery to the
# omiro prebuild project and generate fresh baselines (`--update`) before
# trusting it in CI; hominem's validate-swift.yml (swift-format+test) is
# the current gate.
#!/bin/bash
# Strict checks for Swift, to the style in ~/.claude/skills/swift-style:
#   1. swift-format: layout of the files that changed.
#   2. SwiftLint: banned vague names, force unwraps, size limits (.swiftlint.yml).
#   3. Periphery: unused code and redundant `public`. Anything not in .periphery-baseline.json fails.
# SwiftLint's baseline holds the long files and functions that exist today; shrink it, never grow it.
# Periphery builds the iPhone app, so code used only by the Watch app appears unused; those few
# known cases are in the baseline. Do not add new entries without a reason.
#   scripts/check-swift.sh                 # check
#   scripts/check-swift.sh --update        # accept the current results as the new baseline
set -euo pipefail
cd "$(dirname "$0")/.."

changed=$(git diff --name-only --diff-filter=d origin/main... -- '*.swift'; git diff --name-only --diff-filter=d -- '*.swift')
changed=$(echo "$changed" | grep -v '\.generated\.swift$' || true)
if [ -n "$changed" ]; then
  echo "$changed" | sort -u | xargs swift-format lint --strict
fi

if [ "${1:-}" = "--update" ]; then
  swiftlint lint --quiet --write-baseline .swiftlint-baseline.json || true
  periphery scan --write-baseline .periphery-baseline.json --quiet
else
  swiftlint lint --quiet --strict --baseline .swiftlint-baseline.json
  periphery scan --baseline .periphery-baseline.json --strict --quiet
fi
echo "Swift checks passed."
