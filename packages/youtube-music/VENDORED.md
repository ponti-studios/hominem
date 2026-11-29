# Vendored upstream

`src/vendor/` is a copy of [shencan03/yt-music-node](https://github.com/shencan03/yt-music-node),
a TypeScript port of [sigma67/ytmusicapi](https://github.com/sigma67/ytmusicapi) (both MIT).

| | |
|---|---|
| Upstream repo | `https://github.com/shencan03/yt-music-node` |
| Vendored commit | `13bd449673df155fe04ef8055303ca9724d4a26e` (release 0.1.2, 2026-11-15) |
| Vendored on | 2026-11-28 |
| License | verbatim upstream `LICENSE`, kept at the package root |

## Sync policy

Manual only, never a floating range and never an npm dependency. On an
upstream sync: diff the whole of `src/` against the new commit, copy it over,
re-apply the local edits below, record the new hash here, and run the package
gates plus a live `hominem ytm status`.

## Local edits (the only differences from upstream)

1. `src/cli.ts` and `parseBrowserHeaders` removed — Hominem's only auth path is
   its Chrome cookie harvest, so the DevTools-paste helper is not shipped.
2. `src/index.ts` no longer re-exports `parseBrowserHeaders`; the auth error
   message points at `hominem ytm reauth` instead of the removed CLI.
3. Imports keep upstream's explicit `.ts` specifiers: Bun (the compiled CLI)
   and Node (the CLI's tests) run this source directly, and the package emits
   declaration-only. `@hominem/cli`, the only consumer, enables
   `allowImportingTsExtensions` for that reason.
4. Nothing else. Parsers, endpoints, and types are untouched: the fork is
   narrowed at the facade (`src/facade.ts`), not by editing vendor internals.

## Tooling exclusions

This tree is upstream's, not ours, and it is reviewed upstream. Two gates skip
it so that findings on code nobody here wrote cannot block every pull request:

- `knip.json` ignores `packages/youtube-music/src/vendor/**`. Most of upstream's
  ~50 methods stay in source but unwired — the facade exposes eight — so its
  exports are unused by design.
- `.github/codeql/codeql-config.yml` ignores the same path. Findings are tracked
  against upstream; re-check them on every sync.
