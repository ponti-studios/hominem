# YouTube Music connector

Unofficial YouTube Music access for `hominem ytm`, built on the vendored
client in `@hominem/youtube-music` (`packages/youtube-music`).

Covers library reads, song search, and the full playlist edit surface: create,
add, remove, metadata and privacy edits, and delete.

## Architecture

- `packages/youtube-music` — `yt-music-node` at `13bd449` (MIT; see
  `VENDORED.md`). A narrow facade exposes the eight operations the CLI uses;
  the remaining methods stay unwired.
- `ytm.ts` — in-process dispatch. One `events` row per call in
  `~/.hominem/agent.db` under connector `youtube-music`.
- `harvest.ts` — Chrome cookie harvest and auth-file writer.
- `port.ts` — Spotify-to-YouTube-Music playlist mapping.

## Authentication

Auth is a headers file at `~/.hominem/youtube-music-auth.json`, mode 600,
produced by the Chrome cookie harvest:

- Source: the freshest Chrome profile whose cookie database contains
  `__Secure-3PAPISID`. Only `*.youtube.com` rows are used.
- Decryption: the login Keychain's "Chrome Safe Storage" entry;
  PBKDF2-HMAC-SHA1 (1003 iterations, 16-byte key), AES-128-CBC with a
  16-space IV, then the 32-byte host hash Chrome prepends is removed.
- The Keychain may prompt once ("Always Allow").

`hominem ytm reauth` forces a fresh harvest. The client computes a new
`SAPISIDHASH` per request and reuses a session for 30 minutes.

Cookie domain rule: `.google.com` cookies can belong to a different Google
account than the YouTube session. A jar that mixes accounts reads the library
successfully but returns 401 on every write. Harvest YouTube-scoped cookies
only.

Credentials never appear in logs, audit rows, or error messages. The auth file
is never printed or copied.

## Commands

All commands print one JSON value.

| Command                                                         | Effect                          |
| --------------------------------------------------------------- | ------------------------------- |
| `status`                                                        | Library playlist count and list |
| `playlists`                                                     | Library playlists               |
| `playlist <playlistId>`                                         | Playlist title and tracks       |
| `search <query...>`                                             | Top 10 song results             |
| `create <title> [PRIVATE\|PUBLIC\|UNLISTED]`                    | Create playlist; returns its id |
| `add <playlistId> <videoId...>`                                 | Add tracks                      |
| `add-playlist <playlistId> <sourcePlaylistId>`                  | Append another playlist         |
| `remove <playlistId> <videoId...>`                              | Remove tracks by video id       |
| `edit <playlistId> [--title T] [--description D] [--privacy P]` | Update metadata                 |
| `delete <playlistId> --yes`                                     | Delete; `--yes` is mandatory    |
| `reauth`                                                        | Force a cookie re-harvest       |
| `port <spotifyPlaylistId> [--write]`                            | Map a Spotify playlist          |

## Port

`port` reads a Spotify playlist through the Spotify connector, resolves each
track against YouTube Music, and reports a scored mapping. Dry run by default.

- Searches both the songs and videos shelves across title, artist, and album
  query variants.
- Scores title, artist, and duration. Version signatures stop a remix or
  extended mix from matching the base recording.
- `--write` creates a private `<name>.port` playlist, adds in 100-track
  batches, and verifies the readback with retries. It refuses an existing
  title or an empty match set.

Unmatched tracks are reported with their best candidate and score.

## Invariants

- Network: `music.youtube.com` only; the vendored client hard-codes the origin.
- No credential logging: auth headers and cookies never reach events rows,
  stderr, or error strings.
- Auth file: mode 600, outside the repository.
- No paste flow: the upstream `browser` helper is removed; the harvest is the
  only auth path.
- Timeouts: 30 seconds per request, with caller-supplied `AbortSignal` support.
- Writes are never retried, so a request cannot duplicate a mutation.

## Limits and failure behaviour

- Unofficial API: breakage is expected. Treat a 400 as an upstream change or an
  expired session, in that order.
- Respect ordinary-use rates; batch additions.
- Unknown or failed results are reported as such; never infer success.
- Upstream fixes are manual. Record each sync in
  `packages/youtube-music/VENDORED.md`.

## Not supported

- OAuth through a personal Google Cloud project; the Web Music context rejects
  those tokens.
- `$YTM_CLI`, the Python toolkit, and the retired bridge and daemon routes.
- Header-paste authentication.
