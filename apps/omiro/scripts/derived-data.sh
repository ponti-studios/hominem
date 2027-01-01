# Adapted from Thames on the 2027-01-01 rip-up; used by deploy-device.sh.
# Sourced by scripts/build-sim.sh and scripts/deploy-device.sh (not run on its own).
# Thames has exactly one build folder. Two of them means two sets of Swift packages (4 GB each) and,
# worse, the chance of installing the wrong, older app. This is the only place that names it.
ROOT="${ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
DERIVED_DATA_ROOT="$ROOT/ios/DerivedData"
DERIVED_DATA="$DERIVED_DATA_ROOT/ThamesDeviceDeploy"

# Stops the build when any other build folder exists, and says how to remove it.
require_single_derived_data() {
  local strays=() dir
  for dir in "$DERIVED_DATA_ROOT"/*/; do
    [[ -d "$dir" && "${dir%/}" != "$DERIVED_DATA" ]] && strays+=("${dir%/}")
  done
  if ((${#strays[@]})); then
    printf 'ERROR: more than one build folder. Thames builds only into %s\n' "$DERIVED_DATA" >&2
    printf '  extra: %s\n' "${strays[@]}" >&2
    printf 'Delete the extras (rm -rf <folder>) and build again.\n' >&2
    exit 1
  fi
  # Xcode's own default location. Xcode or a bare `react-native run-ios` leaves these behind.
  for dir in "$HOME"/Library/Developer/Xcode/DerivedData/Thames-*; do
    [[ -d "$dir" ]] && printf 'warning: Xcode keeps another Thames build at %s (rm -rf it; build with the scripts or `npm run ios`)\n' "$dir" >&2
  done
  return 0
}
