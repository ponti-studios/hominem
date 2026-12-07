---
title: Extracting a component into the shared kit
summary: How to move a UI component into @ponti-studios/ui without duplicate copies, broken SSR or a second release.
type: guide
status: active
owner: charlesponti
tags: [design, components, agents]
related: [design-system-strategy.md, web-design-direction.md]
updated: 2026-12-04
---

# Extracting a component into the shared kit

**If a component is clearly reusable, it goes into `@ponti-studios/ui` the first time.**
Not "later", not "in the app for now", not "while another session moves it". Building it in
web first and promoting it afterwards is the expensive path: a second copy, a second API,
a second release, and a week of drift. A component that two apps could use is a kit
component — write it in the kit, release it, and use it in the app.

A component that two apps need lives in `@ponti-studios/ui`. One app's copy plus a
"we'll share it later" note rots into two components with the same name. This is the
short path from "we need a reusable X" to "every app uses the kit's X".

## Before writing anything

1. **Search the kit first.** `grep` the installed package (`node_modules/@ponti-studios/ui`)
   and the ui repo (`~/Developer/ui/src`). Someone may have already shipped it — check
   open PRs too, because a parallel session may be mid-release. If it is not there, build
   it there.
2. **Only genuinely app-bound things stay in the app**: data hooks, router wiring, a
   domain's specific layout. Anything with reusable shape, tokens or behaviour is kit.
3. **Design it before coding** when it is visible. Make three genuinely different options
   as an artifact or a Paper page, share them, and label the picked one "(chosen)". The built
   component matches that study. Do not commit the study to the repo.

## Build it in the kit

- No framework-router imports. An "action" prop takes a `ReactNode` (the app passes its
  own `Link`/`Button`); never `actionLabel`/`actionTo`.
- Reuse kit primitives (`Button`, `SurfacePanel`) instead of restyling a lookalike.
- Pass `className` through with `cn()`; keep values in tokens, never literals.
- Export it from the right group (`src/components/<group>/index.ts`) and make sure
  `package.json`'s export map covers that subpath.
- Add a Storybook story. It is the component's contract.

## Release it

```bash
cd ~/Developer/ui
git fetch origin && git checkout -b fix/<name> origin/main   # always from latest main
make format && make check && make test
git add -A && git commit    # conventional commit
git push -u origin fix/<name>
gh pr create --head fix/<name> --title "feat(<group>): <name>" --body "..."
```

Then: squash-merge the PR → wait for the release-please PR → merge it → confirm the
version with `npm view @ponti-studios/ui version --registry https://npm.pkg.github.com`.
In the consuming repo: bump the catalog pin in `pnpm-workspace.yaml`, `pnpm install`.

**Check the branch immediately before commit and push.** A backgrounded
`commit && push && gh pr create` chain can run after another session has switched the
repo to its own branch, and your commit lands on their work.

## Wire it into the app

- Delete the local copy. The design barrel re-exports the kit's component so call sites
  keep importing from `~/components/design`.
- Adapt call sites to the kit API instead of adding a wrapper with different props.
- If a local wrapper is genuinely needed, it may only re-export or add app glue — no
  duplicated classes or values.

## Verify it

```bash
pnpm --filter=@hominem/web typecheck
pnpm --filter=@hominem/web lint
pnpm --filter=@hominem/web test
pnpm run check   # full gate, before saying done
```

Then, in the browser at the person's real viewport:

1. Restart the dev server **with a clean pre-bundle**: a ui bump leaves a stale
   `apps/web/node_modules/.vite/deps`, which serves the old component and produces phantom
   warnings.
2. Load the screens that use it, desktop and narrow. Check the console for errors and
   compare the SSR HTML with the client DOM.
3. Screenshot the result; a shape change is only done when it looks right.

## Two traps that cost real time

- **Locale-dependent formatting breaks hydration.** `new Intl.NumberFormat(undefined, …)`
  renders with Node's locale on the server (en-US) and the browser's on the client (en-GB),
  so `$50.14` becomes `US$50.14` and React throws a hydration mismatch. Pin the locale
  everywhere text is rendered server-side — and pin the one that matches what the person
  already sees, so the fix changes nothing visible.
- **Two components, one name.** Building a local component "for now" while the kit copy
  lands is how the drift starts. If the kit is getting it, wait for the release or land the
  kit change first; never keep both.

## Checklist

- [ ] Searched the kit (and open PRs) before building
- [ ] Built it in the kit, not in the app — clearly reusable means kit first
- [ ] Design study with three options, chosen one labelled
- [ ] Kit component: nodes not routes, kit primitives, no literals
- [ ] Exported from the group barrel and the export map, with a story
- [ ] Released, catalog bumped, installed
- [ ] Local copy deleted; barrel re-exports the kit's
- [ ] Clean dev restart, console clean, SSR == client, screenshots
- [ ] `pnpm run check` green
