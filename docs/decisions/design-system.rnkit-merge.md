# Merge rnkit into @ponti-studios/ui

## Status

Accepted (2026-12-03)

## Decision

`@ponti-studios/rnkit` folds into `@ponti-studios/ui`'s existing `./native`
entry. One package, MIT, publicly installable. `@ponti-studios/rnkit` is deleted and its repository archived. There is no
shim: Omiro, Still and Thames import `@ponti-studios/ui/native` directly.

The two packages are layers, not duplicates. `@ponti-studios/ui/native` is 269
lines of primitives (`NativeButton`, `NativeSurface`, `NativeBadge`,
`NativeTabBar`) built on `useNativeTheme()`. `ponti-rnkit` is the composed layer
above it: `Drawer`, `ChoiceList`, `ChoicePicker`, `FormGroup`, `SignInScreen`,
and `/motion`. rnkit carries `DrawerColors` / `FormColors` /
`ChoicePickerColors` props only because it had no theme to read; after the merge
`useNativeTheme()` supplies them and those props become optional overrides.

## Why

- **One version, one token source.** A palette change is one release, not a
  coordinated pair.
- **One colour convention.** rnkit's props-passed palettes exist only to work
  around a missing theme; keeping both conventions keeps the drift the design
  system exists to end.
- **One build path.** `src/native/index.ts` is already a Vite library entry that
  externalises `react-native`, and `exports["./native"]` already carries a
  `react-native` condition. The move uses a mechanism that ships today.
- **One CI.** rnkit has no pull-request workflow at all; ui has `validate.yml`.

## Mechanics

- rnkit's sources move under `src/native/` and are exported from
  `src/native/index.ts`. `preserveModules` emits the whole subtree, so the
  existing `native/index` entry needs no new configuration.
- `/motion` becomes `./native/motion` with its own Vite entry and export.
- `react-native-skia` and `react-native-reanimated` stay optional peers.
- `files: ["dist"]` already publishes the output.

## Constraints

- The merge does not fix the registry. Both packages publish to GitHub Packages,
  installing needs a token, and Omiro vendors a tarball for that reason. That is
  a separate problem.
- ui's accessibility gate is Storybook in Chromium: it covers the web surface
  only. The merged package needs a native test target, or the coverage is
  narrower than the single CI suggests. rnkit's current vitest is node-only, so
  only pure logic is tested today.
- Web-only dependencies (`@base-ui/react`, `class-variance-authority`,
  `lucide-react`, `tailwind-merge`) become dependencies React Native apps
  install. Metro bundles only what `dist/native` imports, so shipped bundle
  weight is unchanged; install weight grows.

## Consequences

- `@ponti-studios/rnkit` is gone. Consumers import `@ponti-studios/ui/native`;
  there is no compatibility package to install or check.
- `SignInScreen` is rebuilt once, in its final home. The move happens after the
  sand identity lands in ui and before the rebuild, so no work is done twice.
- A product no longer chooses between two React Native kits.
