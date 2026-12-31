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

**A clearly reusable component goes into `@ponti-studios/ui` the first time** —
not "later", not "in the app for now". Building it in web first and promoting it
afterwards costs a second copy, API, release, and a week of drift. If two apps
could use it, it is a kit component: write it in the kit, release it, use it.

## Before writing anything

1. **Search the kit first:** grep `node_modules/@ponti-studios/ui`, the ui repo
   (`~/Developer/ui/src`), and open PRs (a parallel session may be mid-release).
2. **Only app-bound things stay in the app:** data hooks, router wiring, domain
   layout. Anything with reusable shape, tokens, or behavior is kit.
3. **Design visible work first:** make three genuinely different options as an
   artifact or Paper page, share them, label the pick "(chosen)", and build to
   that study. Don't commit the study.

## Build it in the kit

- No framework-router imports; an "action" prop takes a `ReactNode` (the app
  passes its own `Link`/`Button`), never `actionLabel`/`actionTo`.
- Reuse kit primitives (`Button`, `SurfacePanel`) instead of restyling a
  lookalike. Pass `className` through `cn()`; use tokens, never literals.
- Export from the right group (`src/components/<group>/index.ts`) and cover the
  subpath in `package.json`'s export map. Add a Storybook story — it is the
  component's contract.

## Release it

```bash
cd ~/Developer/ui
git fetch origin && git checkout -b fix/<name> origin/main
make format && make check && make test
git add -A && git commit
git push -u origin fix/<name>
gh pr create --head fix/<name> --title "feat(<group>): <name>" --body "..."
```

Squash-merge the PR → wait for release-please PR → merge it → confirm with
`npm view @ponti-studios/ui version --registry https://npm.pkg.github.com`. In
the consumer: bump the catalog pin in `pnpm-workspace.yaml`, `pnpm install`.

**Check the branch immediately before commit/push:** a backgrounded
`commit && push && gh pr create` can run after another session switched branches.

## Wire it into the app

Delete the local copy and import the kit component directly from
`@ponti-studios/ui/...`. Adapt call sites to the kit API instead of adding a
wrapper with different props. Only keep a file under `~/components/design` when
it adds real app glue (for example a router-bound `RowLink` or `FormActions`) —
never a pure re-export — and no duplicated classes/values.

## Verify it

```bash
pnpm --filter=@hominem/web typecheck
pnpm --filter=@hominem/web lint
pnpm --filter=@hominem/web test
pnpm run check
```

Then in the browser at the real viewport:

1. Restart dev **with a clean pre-bundle** — a ui bump leaves a stale
   `apps/web/node_modules/.vite/deps` serving the old component.
2. Load the screens at desktop and narrow widths; check console errors and
   compare SSR HTML with client DOM.
3. Screenshot; a shape change is done only when it looks right.

## Traps that cost real time

- **Locale-dependent formatting breaks hydration.** `new Intl.NumberFormat(undefined, …)`
  uses Node's locale on the server (en-US) and the browser's on the client
  (en-GB), so `$50.14` becomes `US$50.14` and React throws. Pin the locale
  everywhere server-rendered, matching what the person already sees.
- **Two components, one name.** Never keep a local "for now" copy while the kit
  copy lands — wait for the release or land the kit change first.

## Checklist

- [ ] Searched kit + open PRs
- [ ] Built in kit, not app
- [ ] Three-option design study, chosen one labelled
- [ ] Nodes not routes, kit primitives, no literals
- [ ] Group barrel + export map + story
- [ ] Released, catalog bumped, installed
- [ ] Local copy deleted; barrel re-exports kit
- [ ] Clean dev restart, console clean, SSR == client, screenshots
- [ ] `pnpm run check` green
