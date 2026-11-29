# @hominem/youtube-music

The YouTube Music client behind `hominem ytm`: a vendored fork of
[yt-music-node](https://github.com/shencan03/yt-music-node) (a TypeScript port of
[ytmusicapi](https://github.com/sigma67/ytmusicapi) by sigma67; upstream by
shencan03, both MIT — see [LICENSE](./LICENSE) and [VENDORED.md](./VENDORED.md)).

It replaced the Python toolkit (`ytm.py`, venv, `browser_cookie3`) on
2026-11-28. Nothing is installed from npm: upstream source lives in
`src/vendor/` at a recorded commit, with zero runtime dependencies.

## Surface

`src/facade.ts` exposes only the eight operations the connector uses:

- `getLibraryPlaylists(limit?, signal?)`
- `getPlaylist(playlistId, { limit }?, signal?)`
- `search(query, { filter: 'songs' | 'videos', limit }?, signal?)`
- `createPlaylist(title, description?, { privacyStatus, videoIds, sourcePlaylistId }?, signal?)`
- `addPlaylistItems(playlistId, videoIds, { duplicates }?, signal?)`
- `editPlaylist(playlistId, { title, description, privacyStatus, addPlaylistId }?, signal?)`
- `removePlaylistItems(playlistId, { videoId, setVideoId }[], signal?)`
- `deletePlaylist(playlistId, signal?)`

Auth is a headers file written by the CLI's Chrome harvest:
`YTMusic.fromAuthFile(path)` refuses anything broader than `chmod 600`.

Result shapes are the ones `hominem ytm` has always printed (artists joined
into one string, `count` a number), so the CLI's JSON surface did not move.

## Audited invariants

- **Network:** the vendored client hard-codes `https://music.youtube.com`; no
  base-URL option. Upload endpoints exist in the source but no facade method
  reaches them.
- **Credentials:** header/cookie values are never logged or put into error
  messages. The facade and the harvest only ever report counts and paths.
- **No paste flow:** upstream's `browser` CLI and `parseBrowserHeaders` were
  removed, so a pasted header blob cannot be introduced.
- **Timeouts:** every request has a per-attempt `AbortSignal.timeout`
  (default 30s) and takes a caller signal.
- **Writes:** write calls are sent with `retry: false`, so a retried request
  can never duplicate a playlist mutation.

## Development

```
pnpm --filter @hominem/youtube-music test
pnpm --filter @hominem/youtube-music typecheck
pnpm --filter @hominem/youtube-music build
```

`build` emits declarations only (`build/*.d.ts`); runtime resolution uses
`src/*.ts` under Bun (the CLI bundle) and Node (the CLI's own tests).
