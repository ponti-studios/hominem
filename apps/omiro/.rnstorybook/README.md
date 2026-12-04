# React Native Storybook

The native kit and the app's own screens, on the simulator, with the same
components the app ships.

## Run it

```bash
just mobile run                      # Metro, or `pnpm --filter=@hominem/omiro storybook`
xcrun simctl openurl booted "hakumi-dev://storybook"
```

The route lives at `app/storybook.tsx`. If the dev client shows its launcher,
pick the local server first.

## Adding a story

Drop a `*.stories.tsx` file under `.rnstorybook/stories/` and regenerate the
manifest:

```bash
pnpm --filter=@hominem/omiro storybook:generate
```

`storybook.requires.ts` is generated — never edit it by hand.

## What the decorator gives you

Every story renders inside `NativeThemeProvider` (`colorPreference="light"`)
with page padding, so kit components resolve their tokens exactly as they do in
the app. Add a dark story by wrapping it in
`<NativeThemeProvider colorPreference="dark">`.

## Notes

- The UI needs `react-native-svg`, which is native: a fresh clone needs
  `just mobile rebuild` before Storybook will render.
- pnpm's isolation means `es-toolkit` (a `@storybook/react-native` UI
  dependency) must be a workspace dependency; it is, at the repo root.
