# YouTube Music (custom.youtube-music)

Unofficial integration via a vendored TypeScript port of
[ytmusicapi](https://github.com/sigma67/ytmusicapi), wrapping YouTube
Music's internal web API. Chosen by Chase 2026-10-21 because it offers
the full edit surface Spotify's connector lacks: create/edit/delete
playlists, add AND remove items, reorder, privacy control, library
reads. Converted from the Python toolkit to TypeScript 2026-11-28 —
no Python, no venv, no subprocess, no third-party npm dependency.

## Architecture (FINAL, 2026-11-28): in-process TypeScript, logged wrapper

Chase's ruling (2026-10-22): YouTube Music work runs PROGRAMMATICALLY
on his Mac — never UI clicking, never a bespoke daemon. The connector
is now entirely in this repo:

- `packages/youtube-music` (`@hominem/youtube-music`) — a vendored fork
  of [yt-music-node](https://github.com/shencan03/yt-music-node) at
  commit `13bd449` (a TypeScript port of ytmusicapi, MIT; see the
  package's `LICENSE` and `VENDORED.md`). Upstream source lives in
  `src/vendor/` untouched apart from the import-extension rewrite and
  removal of the paste helper; `src/facade.ts` is the only surface the
  CLI sees (eight playlist/search operations plus `fromAuthFile`).
- `connectors/youtube-music/harvest.ts` — Chrome cookie harvest: reads
  this Mac's Chrome Cookies DB, decrypts with the "Chrome Safe Storage"
  Keychain key, and atomically writes
  `~/.hominem/youtube-music-auth.json` (chmod 600). Cookie values never
  reach stdout, stderr, the audit log, or error strings.
- `connectors/youtube-music/ytm.ts` — `hominem ytm <cmd...>`: calls the
  package in-process and records ONE audit row per dispatched call in
  `~/.hominem/agent.db` (events, connector "youtube-music"), matching
  the old passthrough contract (stdout, stderr, exit code). The wrapper
  owns one policy: `delete` — the irreversible command — refuses
  without an explicit `--yes` (exit 3, named, no external call,
  nothing logged because nothing happened).

There is no `YTM_CLI` env var, no toolkit venv, and no shim. `pnpm
install` is the whole setup; the first authenticated call may still
show the one-time Keychain prompt.

ALWAYS require the agent's report to include playlistId, verified
final count, and full track list; spot-check against the report, and
treat unreported pieces as not done. Verify every mutation by reading
the playlist back before reporting it done.

## Status

Toolkit installed and wrapper ported 2026-11-22, live-verified the
same evening: `reauth` harvested 26 cookies and `status` read 39
library playlists (hiphop.drill at 48, the ponti.hotel line, thames —
lambs x wolves) through the logged wrapper, one events row per call.
Original trial built
and VERIFIED 2026-10-21: authenticated via browser headers; library
read (32 playlists), search, add, remove, reorder, create, edit
(title + privacy) and delete all exercised live the same evening
(proof: 20 US-drill tracks added to his existing YTM `hiphop.drill`,
28 → 48; a remove/re-add/reorder cycle on one track; a throwaway
playlist created, renamed, deleted with no residue).
Python toolkit vendored copy live-verified 2026-11-28: `status` read
37 library playlists through `toolkit/ytm` with the repo-owned venv
(then deleted in the same change once the TypeScript path passed).

TypeScript path live-verified 2026-11-28: `status` read 37 library
playlists; a throwaway `test.ts.migration` playlist went create →
add two tracks → readback (2, with setVideoIds) → remove one → readback
(1) → delete, and the final `status` showed 37 playlists with the
throwaway gone. One `youtube-music` events row per call, no cookie
material in any row. The same run repeated through the compiled
`bun build --compile` binary.

## Auth

**Working auth: cookie harvest at runtime.** `harvest.ts` reads the
signed-in Chrome profile's Cookies DB (freshest profile first),
decrypts `v10` values with the "Chrome Safe Storage" Keychain key
(AES-128-CBC, PBKDF2), and writes the headers file — no DevTools
paste, no manual steps, no `browser_cookie3`. The one-time Keychain
"Always Allow" click happens on the first authenticated run. When
calls start failing with auth errors, `ytm reauth` forces a fresh
harvest; this is expected maintenance on an unofficial route, not a
bug. `~/.hominem/youtube-music-auth.json` is a session credential:
chmod 600, outside the repo, never echo it, never log its contents,
never copy it into memory files, docs, or chat.

**Cookie-domain gotcha (found live, 2026-11-28).** The harvest keeps
only `*.youtube.com` cookies. Chrome's `.google.com` cookies can belong
to a different Google account than the YouTube one; a jar that mixes
accounts reads the library fine but every write (`create`, `add`,
`delete`) returns 401 `UNAUTHENTICATED`. If a write suddenly 401s
while reads work, suspect the cookie jar before the client.

**OAuth attempt (2026-10-22) — minted but rejected by the internal
API.** Chase created his own Google Cloud project + "TVs and Limited
Input devices" OAuth client; the device flow completed and oauth.json
(+ oauth_client.json, both chmod 600) held a valid token with the full
youtube scope. But every library call under the WEB_REMIX context
returns 400 BadRequest: Google accepts third-party-project tokens
only for TV-shaped responses (TVHTML5 context returns 200 with
unparseable output) and the official Data API — not the web-music
context this library's parsers need. Conclusion: for the unofficial
surface, OAuth via a personal Cloud project is a dead end. The Cloud
project itself remains useful if we ever build the official Data API
route (durable, but channel-playlists only + quota). The Hominem CLI
Google token (`hominem auth google`) is a different credential for a
different job (Workspace scopes, no YouTube scope) and cannot
substitute here.

**Classification gotcha (found live, 2026-11-22; still relevant).**
ytmusicapi classifies auth purely on the `authorization` header
(`SAPISIDHASH …` → browser, `Bearer …` → OAuth). The vendored port
classifies on the presence of a `cookie` header and recomputes the
SAPISIDHASH per request, so the harvest still writes a correctly shaped
`authorization` value (from `__Secure-3PAPISID`) — keep it: it is what
the old library and any future re-vendoring expect, and it documents
the credential's origin without exposing it.

**Paste route is gone (history, 2026-10-21).** Upstream's `browser`
CLI and its DevTools-paste parser were removed in the fork, so a
pasted header blob can never enter the repo. The only auth path is
the Chrome harvest above. (The old parser also mis-read HTTP/2
pseudo-headers — one more reason it is not coming back.)

Hosts contacted: `music.youtube.com` (internal youtubei API). The
vendored client hard-codes that origin and exposes no base-URL
override; upload endpoints (`upload.youtube.com`) exist in the
vendored source but no wired facade method reaches them. No
registered-host credential swap is involved; the credential never
leaves this machine except inside those API calls.

## Helper

`hominem ytm <cmd...>` (through the logged wrapper; all output is one
JSON object/array per call; never print the auth file):

- `status` — auth check: count + list of library playlists.
- `playlists` — list library playlists (title, playlistId, count).
- `playlist <playlistId>` — a playlist's tracks (title, artists,
  videoId, setVideoId, duration).
- `search <query...>` — song search, top 10 (title, artists, videoId).
- `create <title> [PRIVATE|PUBLIC|UNLISTED]` — returns playlistId.
- `add <playlistId> <videoId...>` — add songs (duplicates off).
- `add-playlist <playlistId> <sourcePlaylistId>` — append another
  playlist's items.
- `remove <playlistId> <videoId...>` — resolves setVideoIds from the
  playlist itself, then removes. The operation Spotify cannot do.
- `edit <playlistId> --title T --description D --privacy P` — any
  subset.
- `delete <playlistId> --yes` — irreversible; --yes is required.
- `reauth` — force the cookie re-harvest.
- `port <spotifyPlaylistId> [--write]` — map a Spotify playlist onto
  YouTube Music. Dry run by default: every track gets a scored match
  (title/artist/duration, with version words such as remix, extended
  and mixed treated as different recordings) and unmatched tracks are
  reported, never written. `--write` creates a private `<name>.port`
  playlist, adds the matched tracks in order (100 per request), and
  verifies the readback with retries before reporting `orderVerified`.
  It refuses an existing title, refuses an empty match set, and leaves
  a playlist in place only when verification fails.

`port` reads Spotify through the existing `spotify` connector
(`SPOTIFY_CLIENT_ID` / `SPOTIFY_REFRESH_TOKEN`), so it lands Spotify
events rows as well as the one `youtube-music` row for the command.
The resolver is deliberately conservative: a 3:08 original never
matches a 4:40 extended mix, and a remix never satisfies the base
track — those land in `unmatched` with a `bestGuess` for review. It
searches both the songs and videos shelves (canonical recordings are
often only official-audio videos, while the songs shelf returns
covers), and accepts a version-word mismatch when the durations agree
("Radio Edit" at the same length is the same recording).

## Retired record

The Mac bridge (built Oct 22, v1 died silently on the Mac, v2
superseded before activation — Chase killed the approach; its
`bridge_client.ts` port was removed from this repo 2026-11-22) and
the VM-side `bmcp` transport are the retired direct/bridge-mode
record — do not use them for new work. The standalone `ytm-bridge`
repo (restructured Nov 28, then deleted outright the same day once
collapsed here) is gone the same way: no daemon, no launchd, no
tailscale serve, no bearer token — the CLI needs none of it.
`~/ytm-tools` and the in-repo Python `toolkit/` were retired when the
TypeScript package landed; the venv, `requirements.txt`, shim and
pytest suite went with them. `migrate.py` / `second_pass.py` are the
Oct 21 migration record.

## Limits and failure behaviour

- Unofficial API: Google can break it at any time. On unexplained
  400s, first suspect an upstream change or a dead session, in that
  order.
- Respect ordinary-use rates; batch adds in one call where possible.
- A failed or empty result is a result: report it, never invent
  content.
