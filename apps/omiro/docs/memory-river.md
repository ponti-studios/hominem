> Migrated from Thames on the 2027-01-01 rip-up (branch `feat/thames-migration-rip-up`). Thames bundle/story specifics below are superseded by Omiro (`com.pontistudios.hakumi`); treat device-workflow facts as still-valid where they don't name Thames targets.

# PRD: Memory, the river

Status: built and merged to `main` (steps 2 to 5). Open: the phone measurement run (step 1, step 6) and shipping (section 14). This is a living document: tick the delivery steps and add to the decision log as work proceeds.
Owner: Charles. Written against `main` at c13fa88; brought up to date with `main` at af342af (2026-10-10).
Guides: `docs/THESIS.md`, `docs/PRODUCT_PRINCIPLES.md`.
Design: the Memory design study contains the `Memory · sign in` and `Memory · the river` screens (in the order a person meets them, including loading, empty and nothing-matches states), plus the chosen delete and back directions and later-phase options (section 12). Motion behavior is specified in section 6 and the decision log; interactive studies live in `docs/motion`.

## 1. Summary

Settings > Memory shows what Thames has kept about you on your Hominem account. It used to be a plain list of at most the newest 50 facts. The river replaces it: one continuous list of every fact, newest first, that never shows a page edge. Everything is stored on the phone and filled in from the server in the background, so opening Memory, scrolling, scrubbing through time and searching are all instant and work with no service.

The point is that the person never meets "pagination". It is a transport detail the app handles.

## 2. Problem

- The list endpoint returns at most 50 facts and has no way to ask for more, so facts older than the newest 50 are invisible and cannot be deleted. (Copilot raised this on PR #30; the thread is still open.)
- A list that is fetched when the screen opens means a wait, a spinner, and an empty screen with no service.
- A long flat list has no way to move through time or find one fact quickly.

## 3. Goals

1. Every fact the person has is reachable. A person is expected to have up to about 2,000 (section 4); the app is tested at 5,000 as a stress test and nothing is built for more.
2. Opening Memory shows facts immediately, from the phone, with or without service.
3. The person can reach any month in about a second (scrub) or any word in a keystroke (search).
4. Deleting a fact is immediate, reversible for a few seconds, and never leaves a stale row.
5. The screen feels physical: motion and haptics that follow the finger (section 6).

## 4. Non-goals

- Limits on how much memory a person can keep, and a worker that deduplicates and merges facts. Charles's view (2026-10-10): the platform should cap a person at about 2,000 facts, kept tidy by a daily server-side worker, so a person never reaches 5,000. That is a separate design discussion and is not built here; this PRD only assumes the cap is coming.
- Learning facts from conversations (the profile builder). This PRD only changes how stored facts are shown.
- Adding or editing facts in the app. (A later "remember this" action is separate.)
- Semantic or voice search (option 2) and the review deck (option 3). Later phases.
- Memory on the Apple Watch. Not built, by decision (2026-10-10): the Watch is a remote that cannot be used without the phone, so the phone holds, shows and manages memory. Nothing in this PRD touches the Watch app.
- Sync of anything other than the facts list. No other data moves.

## 5. Users and scenarios

One user: Charles, and people like him who turn "Remember me" on.

1. *Open and glance.* Opens Memory on the train with no service. Sees the newest facts at once; the app, not this screen, says there is no service.
2. *Go back in time.* Has 900 facts. Wants the one from March. Drags the rail; a pill reads "March 2026" and follows the thumb. Lifts the finger on March.
3. *Find one.* Types "sleep". The list narrows as they type; non-matches collapse away. Clears the field and is back where they were.
4. *Clean up.* Swipes a wrong fact away, or holds a row and picks several. They collapse. A toast offers Undo for 5 seconds.
5. *First time.* Just signed in with 1,284 facts on the account. Sees the newest at once while older ones arrive in the background.

## 6. Experience and motion

All screens are static designs in the studies. This table is the motion spec; the screens show the states, and where they disagree this table wins. Numbers are starting points to tune on a device. Interactive motion studies live in `docs/motion` when available.

| Interaction | Behaviour |
|---|---|
| Open | The list and the rail fade in together over about 400 ms. (A per-row cascade was tried and dropped: it left the top blank while the rows below were already showing.) |
| Scroll | Native scroll physics. The rail thumb appears while scrolling and fades 1.5 s after it stops. Month headers are sticky. |
| Scrub | Touching the rail grabs the thumb (it widens). The list follows the thumb 1:1. A pill with the month and year rides beside the thumb and changes with a short crossfade. Crossing a month boundary fires a selection haptic and lights that tick. Releasing keeps the list where it is. |
| Fast scrub | No blur, dimming or placeholder rows: the list follows the thumb and the pill names the month. (Tried and removed, see the decision log.) |
| Search | The field sits at the top of the list, under the title. Matching is live on each keystroke. Non-matches collapse (about 200 ms), matches slide up, the matched text is highlighted mint. The corner count changes to "3 of 1,284". The field is a full pill: a tap anywhere on it focuses it, its edge turns mint while focused, and there is no clear button. Clearing restores the previous scroll position. |
| Delete | Swipe a row left: a Delete action shows behind it; a long swipe deletes at once. Hold a row to choose several (checks on the rows, "Select all in <month>", a bar with Cancel and Delete N); Delete N removes them together. In both cases the row swipes out then collapses; the rows below close the gap. A toast "Removed · Undo" ("Removed 3 · Undo" for several) shows for 5 s. Undo re-inserts the row(s) at its place with the same collapse in reverse. The server delete is sent when the toast ends, not before (see 9.4). |
| Back | Memory is a page pushed onto Settings, not a screen that slides up. A "‹ Settings" control at the top left names where it goes, and a swipe from the left edge (a 24 pt strip) follows the finger; past a third of the width, or a quick flick, it goes back, otherwise it snaps home. Settings shows beside the screen while it moves. The rail is on the right and row swipes start in the middle, so the edge is free. |
| Getting facts | While the first sync runs, the rows that have not arrived are shimmering skeletons below the real rows. They are replaced in place; the list does not jump. |
| No service | Not a state of this screen. The app shows it (app layout); the list keeps working from the phone. Everything except syncing and server deletes still works. |
| Nothing matches | Quiet one-line text: Nothing matches "zebra". |

Copy rules (chase-review): calm wording, one-line hints, no alarm colour for lost service. The count line in the corner is the only place counts appear. Every title above exists in the Memory study and the reverse.

## 7. Functional requirements

**R1. Local store.** All facts the account has are kept on the phone and survive relaunch. The Memory screen reads only from the store, never waits for the network to draw.

**R2. Background sync.**
- On opening Memory (and on app foreground, at most once a minute) ask the server for facts changed since the last sync (`since`), newest first, and merge them.
- On the first sync, or after the store was cleared, page backwards through all facts newest-first, 100 at a time, until the server returns fewer than a page. The newest 100 are drawn before the rest arrive.
- Sync never blocks scrolling, never reorders rows under the finger, and ignores a second request while one runs.
- A failed sync keeps what is on the phone and says nothing on this screen (the app layout shows no service). It retries on the next open or foreground.

**R3. List.** Newest first by `createdAt` (ties by id). Grouped under month headers ("October", then "September"; the year is added once the list passes into a previous year, "March 2025"). Each row shows the fact text (wrapped, up to 4 lines, then "…") and "Saved <Mon d>" (with the year when not this year).

**R4. Rail and scrub.** Shown only when the list is longer than 2 screens. One tick per month; a longer tick at each year start. The thumb position is the scroll position mapped across the whole list by month, not by row count, so a quiet month is not a sliver.

**R5. Search.** On-device, over every stored fact, case- and diacritic-insensitive, matching on word prefixes first then substrings. Results keep newest-first order. The query is not sent to the server.

**R6. Delete.** Removes the row at once from the store and the screen; sends `DELETE /api/memory/:id` after the Undo window; if the server answers 404 the row stays gone, if the request fails it is retried on the next sync and the row stays hidden meanwhile. Undo before the request cancels it.

**R7. Account changes.** Signing out or turning "Remember me" off clears the store and shows the existing signed-out state. Signing in as a different account never shows the previous account's facts (the store is keyed by the signed-in email).

**R8. Count line.** One small line in the top-right corner of the list: "1,284 facts" when synced, "312 so far" during the first sync, "3 of 1,284" while searching. (The status card this replaced took a quarter of the screen to say a number.) The search placeholder reads "Search 1,284 facts" and follows the same count.

**R9. Empty and edge states.** Loading (nothing here yet while the first sync runs: a spinner, "Getting your facts" and skeleton rows), still getting the rest (skeleton rows under the real ones), nothing kept yet, and nothing matches. A signed-out session shows the nothing-kept state (the sign-in is in Settings, not on this screen). There is no "no service" state on this screen. A fact with very long text is clamped in the list. Tapping a row opens it in place to show the full fact; delete is by swipe or by holding to choose several (see the decision log). VoiceOver gets a Delete action on each row. Going back is the "‹ Settings" control or the left-edge swipe (section 6).

## 8. Success measures (checked on a device, Release build)

| Measure | Target |
|---|---|
| Memory opens with facts drawn | under 100 ms from tap, 5,000 facts, no service |
| Scroll and scrub frame rate | 60 fps sustained (120 on ProMotion) with 5,000 facts |
| Search latency | keystroke to updated list under 50 ms at 5,000 facts |
| First sync of 5,000 facts | under 10 s on LTE; first screenful drawn before it ends |
| Data on the phone | under 3 MB at 5,000 facts |
| Bridge traffic while scrolling | no per-row native calls on the scroll path |
| Reduce Motion, VoiceOver | every interaction usable; the rail and pill have accessibility labels and adjustable-value support |

Add the numbers to the device test log once measured. 5,000 is a stress size; a person is expected to hold about 2,000 or fewer (section 4).

## 9. Technical design

### 9.1 Server (hominem `services/api`)

`NoteRepository.list` already supports `offset`, `since` (updated at or after), `query`, `sortBy` and `limit` (up to 100). The memory route (`src/rpc/routes/memory.ts`) exposes only `limit`. Changes:

1. `GET /api/memory` accepts `limit` (max 100), `before` (a cursor from the previous page), and `since` (ISO time). Order is `createdAt desc, id desc`.
   - Prefer a **keyset cursor** (`before=<createdAt>_<id>`) over `offset`: facts can be added while the phone is paging backwards, and offset would then repeat or skip rows.
   - The response is `{ memories, next }` where `next` is the cursor for the following page or `null`.
2. A way to learn about deletes, because deleted notes simply disappear: either (a) `GET /api/memory/ids` returning every id and `updatedAt` (about 40 bytes each, 200 KB at 5,000) which the phone diffs against its store, or (b) soft-delete tombstones returned by `since`. Recommend (a) for phase 1: it needs no schema change and also repairs any drift. Call it at most once a day and on a full refresh.
3. `since` currently means `updatedat >= since`; the phone must pass the last server time it saw (the response includes `serverTime`) and tolerate re-receiving the boundary rows.
4. Keep the existing `PATCH` and `DELETE` routes unchanged. Keep zod validation in `memory.schema.ts` with tests (numeric-string preprocessing as for `limit`).

Open server question: the hominem change goes in its own PR first (its own tests, in the same style as #403/#404), with Thames pinned to nothing new until it is merged and deployed to `api.ponti.io`.

### 9.2 ThamesCore (Swift)

- `MemoryStore` (actor, in `ThamesCore/Sources/ThamesCore/Memory`): one SQLite database per account (GRDB, a single file at rest), named from the account's address and kept in Application Support, excluded from backup, protected until first unlock. Tables: `facts` (id, content, created and updated time, and the text folded to lower case without accents for search), `hidden` (facts removed and waiting for the server delete) and `meta` (sync times, the resumable walk). The screen's questions are queries: a window of the list is `LIMIT/OFFSET` over an index on `(created_at, id)`, the month sections are a `GROUP BY` on the first seven characters of the time, search is `instr` on the folded text then word-start ordering, kept for the next window of the same search and dropped on any change. Every merge is a committed write, so a first sync cut short really does resume. A database that cannot be opened is deleted and refilled from the server. The JSON file of the earlier store is carried over once, then deleted. See the decision log, 2026-10-10, for why SQLite and not Core Data.
- `MemoryService` gains `page(before:limit:)`, `changes(since:)` and `ids()`. `HominemMemoryService` implements them against the new routes. The existing offline fallbacks stay.
- `MemoryAccount` stays the single `@MainActor ObservableObject`. It exposes the status line and a small `MemoryRiverState` (count, months for the rail, sync state) and runs sync, delete with undo, and search against the store. Tests use the existing fake service pattern plus a real temp-directory store.
- Search and month-index logic are pure functions with tests (diacritics, prefix vs substring, month boundaries, year headers, a quiet month).

### 9.3 Bridge and React Native

The river must not push 5,000 rows through the bridge as one JSON blob on every change (today the whole state is sent as JSON; fine for 50 facts, wrong for thousands).

- Native owns the facts. The bridge sends a small state (count, months, sync state, status line) with the existing `memory` event.
- JS asks for rows by range: `MemoryBridge.rows(start, count, query?)` resolves a window; the list asks for the visible window plus a buffer. Rows are validated with zod (`memoryFactSchema`) as today.
- The list is a virtualised list (`FlatList` tuned with `getItemLayout`-style estimates, or FlashList if it is added; decide in the spike, 11.1). Month headers are sticky.
- Scrub: the rail maps a touch position to a month and then to a row index from the month index; the list jumps with `scrollToIndex`. No per-row native calls on the scroll path.
- Delete, undo and search call the bridge; the screen state is the single event stream, as now.
- Styles in `useStyles(makeStyles)`, no inline styles; text from `src/domain/memory.ts` helpers (`factsLabel`, `savedLabel`, and new month/pill helpers with tests).

### 9.4 Delete and Undo

The row is hidden at once. The server request is deferred until the toast ends (5 s) so Undo is only a local state change and never an API "re-create". If the app is backgrounded or killed inside the window, the delete is sent on next launch from a small pending-deletes list in the store (so the person's tap is never lost).

### 9.5 Haptics

No haptics module exists. Add a small native `Haptics` method on the memory bridge (`UISelectionFeedbackGenerator` for month ticks, a soft impact for the toast and thumb grab), with the generator prepared on touch down. No new dependency.

### 9.6 Motion implementation

The project has no Reanimated or gesture-handler. Use React Native `Animated` with the native driver for opacity, transform and the thumb, and `PanResponder` for the rail. The spike (11.1) decides if that holds 60 fps; the fallback is a small native rail view.

## 10. Risks

| Risk | Mitigation |
|---|---|
| Scrub drops frames in JS | Spike first; keep the scroll path free of bridge calls; fallback is a native rail view |
| Deletes made on another device never reach the phone | `ids()` reconcile, daily and on full refresh |
| First sync is slow on a bad connection | The newest 100 draw first; sync resumes later and never blocks |
| `since` boundary or clock skew misses a fact | Use the server's `serverTime`, overlap by a few seconds, merge by id |
| Store corruption | SQLite transactions (a crash leaves the last committed state); a database that cannot be opened is deleted and re-synced (the server is the source of truth) |
| Another account's data shown after sign-in change | Store keyed by the signed-in email; cleared on sign-out; tested |
| Privacy: facts now sit on the phone | Application Support, excluded from iCloud backup, file protection `completeUntilFirstUserAuthentication`; cleared on sign-out |

## 11. Delivery plan

Each step is a PR that follows the ship skill.

1. **Spike (no PR).** A throwaway screen with 5,000 generated facts: measure scroll, scrub with PanResponder + Animated, and the native-window bridge. Decide FlatList vs FlashList and JS rail vs native rail. Record results in the device test log.
2. **Hominem route.** Cursor paging, `since`, `ids`, schema and route tests. Merge and deploy.
3. **ThamesCore store and sync.** `MemoryStore`, service additions, sync, delete with Undo, search, month index; Swift tests.
4. **Bridge and list.** Range API, zod payloads, the river screen with sticky headers, status card, loading, no-service and nothing-matches states; Jest tests.
5. **Rail, scrub and motion.** Rail, pill, haptics, open cascade, search collapse, delete collapse, Undo toast, Reduce Motion paths. Update the study for screen changes and the motion study/PRD for animation changes.
6. **Ship.** TestFlight, install on both devices (the Watch app is unchanged, and stays so), measure section 8 on the phone and add to the device test log. Resolve the PR #30 pagination thread.

## 12. Later phases (design alternatives kept in the studies)

- **Phase 2: Watch Crown. Dropped** (2026-10-10). Memory is not shown on the Watch at all: it cannot be used without the phone, there is little to do with a memory on a wrist, and deleting one there would be clumsy. The options are kept in the Memory study as a record. If Memory ever reaches the Watch it is a new PRD.
- **Phase 3: Ask, don't scroll (option 2).** Voice or typed question answered from the facts with the matching facts shown. Needs a semantic search route in hominem (embeddings already exist) and a way to compose the answer.
- **Phase 4: The deck (option 3).** Ten facts at a time, oldest first, keep or forget, "on this day". Needs nothing beyond the paging added here.

The store, sync and range API built here are the base for all three.

## 13. Questions, answered

Answered against `docs/THESIS.md` and `docs/PRODUCT_PRINCIPLES.md` (both inferred drafts; Charles can overrule any of these).

1. **Tap a row: a sheet or in place?** In place. The row grows to show the full fact, and a second tap or tapping elsewhere closes it. *Principles 2 (say less) and 4 (physical):* a sheet puts a screen between you and a sentence; a row that opens under your finger does not. Delete is by swipe or hold-to-select, so the quiet list has no permanent buttons (an earlier draft put a bin under the opened row; see 2026-10-09 in the decision log). The canvas board "Memory · the river" frame 4 shows it.
2. **Undo window.** 5 seconds, as proposed. *Principle 6 (you own it):* removal is reversible, and it is the same window as the existing Remembered toast, so the app has one rhythm for it. The server delete waits until the window ends, so Undo is never an API "re-create".
3. **Daily `ids()` reconcile or tombstones?** Reconcile now (daily, on full refresh, and when the phone suspects drift). *Principles 9 and 13:* it needs no server schema change, it is simple enough to trust, and it also repairs any other drift. Add tombstones only if the account grows past the size where a 200 KB ids list per day stops being cheap (about 50,000 facts).
4. **Year in the pill.** Only when it differs from this year ("March 2026" this year reads "March"; the pill adds the year for earlier ones). *Principle 2 (say less).* Month headers in the list follow the same rule.

## 14. Progress

Tick a step when its PR is merged; put the PR link next to it.

- [x] Design: options, the river chosen, main pages updated ([#33](https://github.com/ponti-studios/Thames/pull/33))
- [x] PRD written ([#33](https://github.com/ponti-studios/Thames/pull/33)); progress list, thesis and principles, questions answered ([#34](https://github.com/ponti-studios/Thames/pull/34), [#35](https://github.com/ponti-studios/Thames/pull/35))
- [x] Canvas: "a fact opened" and "removed · Undo" boards; memory canvas cleaned up into flow boards ([#40](https://github.com/ponti-studios/Thames/pull/40)); one board per scale option ([#43](https://github.com/ponti-studios/Thames/pull/43))
- [ ] 1. Spike: scroll, scrub and bridge at 5,000 facts. Simulator done (section 16). The phone run is replaced by measuring the real river on the phone and Watch together (step 6).
- [x] 2. Hominem route: cursor paging, `since`, `ids` ([ponti-studios/hominem#405](https://github.com/ponti-studios/hominem/pull/405), deployed to api.ponti.io, index migration ran)
- [x] 3. ThamesCore store and sync: `MemoryStore`, paged sync, deferred delete with Undo, month index and search, Sample facts ([#44](https://github.com/ponti-studios/Thames/pull/44))
- [x] 4. Bridge and list: native `river` and `rows` windows, month headers and rows from the phone's own copy, search, open in place, delete with Undo ([#46](https://github.com/ponti-studios/Thames/pull/46))
- [x] 5. Rail, scrub and motion: rail, month pill, haptics, scrub, open cascade, collapse, swipe-out ([#46](https://github.com/ponti-studios/Thames/pull/46), [#47](https://github.com/ponti-studios/Thames/pull/47)); month pill and tighter rows ([#48](https://github.com/ponti-studios/Thames/pull/48)); scrub prefetch and warm-up ([#49](https://github.com/ponti-studios/Thames/pull/49)); the placeholder, header-hiding and blur experiments of #50 to #52 were later removed (#59)
- [x] Sign-in messages: clear on input change, calm problems not red ([#41](https://github.com/ponti-studios/Thames/pull/41)), settle in and out ([#42](https://github.com/ponti-studios/Thames/pull/42)); one sign-in board ([#58](https://github.com/ponti-studios/Thames/pull/58))
- [x] Developer options (tap the build line seven times; Sample facts moved there) ([#47](https://github.com/ponti-studios/Thames/pull/47), options on [#45](https://github.com/ponti-studios/Thames/pull/45))
- [x] Polish after use: corner count, loading and empty states, no status card ([#54](https://github.com/ponti-studios/Thames/pull/54)); no "No service" state and one river board ([#56](https://github.com/ponti-studios/Thames/pull/56)); search field per design and a simpler scrub with no blur ([#59](https://github.com/ponti-studios/Thames/pull/59))
- [x] Delete: swipe a row, hold to choose several, one Undo for a batch ([#60](https://github.com/ponti-studios/Thames/pull/60)); going back: "‹ Settings" and a left-edge swipe, no check mark ([#60](https://github.com/ponti-studios/Thames/pull/60))
- [x] Store moved to SQLite (GRDB), measured in section 18 ([#63](https://github.com/ponti-studios/Thames/pull/63))
- [x] 7. Watch Crown (phase 2): dropped, Memory stays on the phone ([#62](https://github.com/ponti-studios/Thames/pull/62) keeps the options as a record)
- [ ] 6. Ship: measure section 8 and add the numbers to `docs/DEVICE_TEST_LOG.md` (done together with the Watch, on one walk), TestFlight when Charles says. The PR #30 pagination thread is answered and resolved (2026-10-10)

### What is next

1. **Measure the river on the phone.** Release build of `main` with Sample facts on (5,000 facts), no service: time to first rows, scroll and scrub frame rate (120 Hz), search latency, first sync time, size on disk; record in `docs/DEVICE_TEST_LOG.md`. This closes step 1 and most of step 6. Charles's rule was to test phone and Watch together on one walk once the Watch is level with the phone; with no Memory on the Watch, to confirm with Charles whether the Memory work is ready for that walk now or waits on other Watch work.
2. **Try the new gestures by hand** on the walk: the left-edge swipe back, the row swipe and hold-to-select (driven on the simulator; the Jest tests call the back and Delete callbacks and the long press directly, not the swipe gestures; not yet by hand). Note anything that fights.
3. **TestFlight**, only when asked ([`docs/TESTFLIGHT.md`](../TESTFLIGHT.md)).
4. **Later phases**, not started: Ask and the deck (section 12). Not planned: FTS5, tombstones or anything built for more than 5,000 facts (decision log, 2026-10-10). The cap and the consolidation worker are a separate design discussion.

Settled, not open: Sample facts stays in the app behind developer options (decision log, 2026-10-10).

## 15. Decision log

Newest first. One line each: the date, what was decided, why.

- 2026-10-10: No Memory on the Apple Watch, and the Watch Crown (phase 2) is dropped. The Watch is a remote: it cannot be used without the phone, which holds the keys and all the logic, so memories on the Watch cannot be acted on, and viewing or deleting them on a wrist is a poor experience at that screen size. The phone holds, shows and manages the list. This supersedes the three entries below about the Watch Crown (options A, B and C, B and C together, and the remote design with 100 facts). The canvas keeps the options board as a record; the built Watch Memory board was removed. The SQLite store still stands for the phone (partial writes, crash safety, windows) even though the Watch no longer needs it.
- 2026-10-10: The Watch is a remote for the phone, so it does not keep every memory. Today the Watch cannot talk to the model without the phone (the phone holds the OpenRouter keys and all the logic; the Watch says "waiting for iPhone"), so a full copy on the Watch buys nothing. It keeps the newest 100 facts (a count, not a date, so the size is predictable; about a month or two at a typical rate; tune on the walk) and the name and count of every month, so Months opens at once. A month older than that, or a scroll past the 100, loads from the iPhone: a calm loading state ("Getting August"), and "Needs your iPhone" when it is out of reach (never red, never an error). Read only. This replaces "the Watch holds the whole list" and the question of how to get the whole list onto the Watch. Canvas: "Memory · Apple Watch", frames 6 and 8.
- 2026-10-10: How big memory should get. A person's memory is expected to stay around 2,000 facts or fewer, and a daily server-side worker (deduplicate, merge related facts) is how it stays that way; 5,000 would mean the platform stores too much, too loosely. So 5,000 is a stress-test size, not a target, and 20,000 is out of scope. Limits and the worker are a separate design discussion, not implemented now. What this changes here: the Watch holding the whole list is plainly fine (about 300 KB at 2,000 facts); FTS5, tombstones and anything built for 20,000 or 50,000 facts are dropped from the plan; SQLite stays, for the Watch, partial writes and crash safety rather than for scale. What it asks of the sync: a worker that merges and deletes facts on the server makes the daily `ids()` reconcile matter more, so it must stay.
- 2026-10-10: The Watch Crown (phase 2) is options B and C together, not A. One fact per screen (A) would take forever at 2,000 facts. Memory on the Watch is two pages side by side (page dots): **All**, a list of every fact newest first that the Crown scrolls (a fast turn shows a month-and-year pill), and **Months**, a list of month and year (never days, with a count each) that the Crown scrolls. Tap a month to see only its facts; swipe right to go back; tap a fact to read it whole. Read only (delete stays on the phone, where Undo and batches live). (Revised the same day, see the next entry: the Watch does not hold the whole list.) Canvas: Memory page, "Memory · Apple Watch"; the options stay in "Options considered".
- 2026-10-10: The on-phone store is SQLite through GRDB, not Core Data and not the JSON file, and it moves now rather than at 20,000 facts, before the Watch is built on it. Core Data is not a rival database: it is Apple's object-graph layer, and it keeps its data in SQLite underneath (SwiftData is a newer layer over Core Data). So the choice is whether to sit behind an object layer or ask SQLite directly. Here the data is one flat table with no relationships, the questions are "rows 400 to 500", "how many in each month" and "which contain this", and the server is the source of truth, so Core Data's strengths (object graphs, change tracking, faulting, CloudKit mirroring, `@FetchRequest`) do not apply, while its costs do: a model file to compile into a Swift package, managed object contexts and their thread rules, and no direct FTS5. SQL answers each question in one statement and the Watch can open the same code. The cost of SQLite here is one dependency (GRDB, MIT, maintained, supports watchOS 7 and Swift 6). At 5,000 facts the JSON store was not slow (decoding 7 ms); the reasons to move now are the Watch (a second store that holds a window, on a device with little memory), writes that cover only what changed instead of the whole list, a store that survives a crash mid-write, and room to grow to 20,000 facts and beyond without redoing it later. The old JSON file is carried over once.
- 2026-10-10: Sample facts stays in the app for good (developer options, refused in App Store builds). Developers need an easy way to try the Memory screen at 5,000 facts because it will change a lot. This closes the question; do not revisit it when the river ships.
- 2026-10-10: The Watch Crown (phase 2) is built next, ahead of Ask and the deck. Charles will not test the river on a device until the Watch is level with the phone, then tests both together on one long walk, because that is how people will use it. So the phone measurement run (section 8) waits and is done together with the Watch.
- 2026-10-10: Sync also runs when Memory is opened and when the app returns to the foreground, at most once a minute (R2), so the list is fresh without a restart. Built in `useMemory.refreshSoon`.
- 2026-10-10: The open motion is one fade of the whole list, not a row-by-row cascade. The cascade covered only the first 8 rows, so rows lower on a tall screen showed at once while the top ones were still blank. Charles chose the single fade.
- 2026-10-10: Going back. Memory is a pushed page, not a slide-up screen: a "‹ Settings" control names where it goes and a swipe from the left edge follows the finger back; the check mark is gone (it read as "save"). Options on the canvas Designs page: A back control and edge swipe (chosen), B sheet with grabber, C Memory as a tab. Row swipes and the rail are away from the left edge. The sign-in sheet and the pickers keep the check mark: they are true sheets.
- 2026-10-10: The Memory screen is no longer a full-screen modal that slides up. It is a transparent modal that pushes in from the right (so Settings shows beside it while it moves). This supersedes the 2026-10-09 note that Done closes it.
- 2026-10-09: The search field matches the design: it has the shared magnifier from the icon catalog, a mint edge while focused, no clear button (the system one was dark on dark), and a tap anywhere on the pill focuses it.
- 2026-10-09: Delete is two gestures, chosen from three options on the Designs page ("Memory · delete · options considered"): swipe a row (A) and hold to choose several (B). Search then delete all matches (C) was not chosen: one tap could remove hundreds. The opened row no longer has a bin, so there is one way per gesture; VoiceOver keeps a Delete action. Undo covers a batch with one toast.
- 2026-10-09: Removed the fast-scrub blur and stretch, the placeholder (loading) rows under the list, the hidden month header, and the `@react-native-community/blur` dependency. The placeholder layer, drawn under a transparent list header, showed card-coloured rows behind the search field for a moment after a scrub. Simpler to draw nothing extra: rows not yet loaded still show as skeleton bars in their own place, and the list jumps to the real top (count and search) at the start of the rail. This supersedes the entries about blur, loading rows and the hidden month header (and the fast-scrub dim and stretch) below.
- 2026-10-09: The Memory screen has no "No service" state. Connectivity belongs to the app layout, once, not to each screen. The corner count loses its "· No service" suffix and the canvas states are merged into the one "Memory · the river" board.
- 2026-10-09: The "Getting your facts" / "Facts kept" card is gone. The count is one small line in the top-right corner of the list ("5,000 facts"; "312 so far" while syncing; "3 of 5,000" while searching; "· No service" offline). With nothing to show there are two full states: a loading state (spinner, "Getting your facts", skeleton rows) and an empty state ("Nothing kept yet"). Why: the card spent a quarter of the screen on a number.
- 2026-10-09: Whole-list blur on a fast scrub now uses a native blur view (`@react-native-community/blur`), since React Native's `filter: blur` is Android-only on iOS. Rows are 72 pt; rows not yet loaded under the rail draw as placeholder bars, the sticky month header hides while the rail is in use, and the list prefetches under the rail and warms the rest in the background.
- 2026-10-09: Step 5 motion built to the table in section 6, with two changes. Fast scrub dims the list to 70% and stretches it 2% (React Native has no cheap blur), settling in 120 ms; it starts above 2.4 px/ms and stops below half that. Search, delete and Undo use one 220 ms ease-in-out layout animation when the list changes (not while a sync is still arriving, and not during a scrub). Reduce Motion skips all of it.
- 2026-10-09: Developer options chosen: tap the build line seven times (option A). The count shows from the fourth tap and starts again after two seconds. The App Store build refuses (TestFlight receipt is "sandboxReceipt", App Store is "receipt"; Debug and simulator builds count as allowed). The Sample facts switch moved out of Memory into a Developer section; Hide developer options turns Sample facts off first, and the section also shows while Sample facts is on, so nobody is stranded in sample mode.
- 2026-10-09: Steps 4 and 5 (list, rail, scrub) built. Closed rows show two lines and an opened row shows the whole fact. The Memory screen was made full screen, not a page sheet (the full-screen modal itself was replaced on 2026-10-10): a page sheet closes when dragged down anywhere, and `allowSwipeDismissal={false}` and `isModalInPresentation` did not stop a drag on the rail from closing it in the simulator. Done closed it. The canvas boards now draw the pushed page.
- 2026-10-09: Step 3 built. The store is one file per account, keyed by the signed-in email (the account state has an email, not a user id) and named from its hex, so another account never reads it; it is excluded from backup and cleared on sign-out or when Remember me is turned off. A first sync that is cut short resumes from its saved cursor; a later one asks for `since` the last server time minus 5 s and merges by id; ids are compared with the server about once a day. Search puts facts with a word that starts with the query first, then facts that only contain it, each newest first. Month sections use the UTC month of `createdAt`, taken from the text. Delete hides the fact at once and sends the server delete after the 5 s window; deletes still waiting when the app closes are sent on the next sync, and a 404 counts as deleted.
- 2026-10-09: Settings > Memory > Sample facts added (in every build, TestFlight included) so the river can be tried at 5,000 facts without an account. It swaps in `SampleMemoryService`, which serves `SampleFacts.json` page by page with a short delay and moves the dates so the newest is always a minute old. It uses its own store folder, so the real account's facts are never touched. It is a testing tool, not a product feature, so it is not on the canvas. It stays for good (decision log, 2026-10-10).

- 2026-10-09: Memory canvas cleaned up: ten loose main-page boards became three flow boards in reading order (turn on, the river, states), main boards are stills and unbuilt ones are labelled, the Designs page no longer repeats the chosen river frames or the shipped sign-in screens, and sign-in error states and the Undo toast were added.
- 2026-10-09: Server paging merged (hominem#405) and deployed automatically (hominem's deploy workflows run after a merge that passes its checks; the migration and the API deploy both finished green). Contract as built: `GET /api/memory?limit=1..100&before=<cursor>&since=<ISO>` returns `{ memories, next, serverTime }`; `GET /api/memory/ids` returns `{ memories: [{ id, updatedAt }], serverTime }`. `serverTime` is the database clock read once per walk and the same on every page; use it as the next `since`, minus a few seconds of overlap, and merge by id. The cursor is opaque. Added the index `(owner_userid, kind, createdat DESC, id DESC)`.
- 2026-10-09: Spike on the simulator: a stock FlatList with a JS-driven rail holds 60 fps at 5,000 facts; native windows over the bridge cost under 3 ms. Decision: build the rail in JS, no native rail yet, pending the phone run.
- 2026-10-09: Open questions answered from the thesis and principles: tap opens the row in place, 5 s Undo, daily ids reconcile (tombstones later), year shown in the pill only for earlier years.
- 2026-10-09: THESIS.md and PRODUCT_PRINCIPLES.md written (inferred) so PRDs can be checked against them.
- 2026-10-09: The river is chosen over Ask and the Deck. Browsing and finding is the base all three need; Ask and the Deck are later phases. The Watch Crown is a later phase and is not on the main pages.

## 16. Spike results (step 1)

Code: branch `spike/river` (throwaway, never merged): `src/ui/RiverSpike.tsx` plus `spike*` methods in `ios/Thames/MemoryBridge.swift`. It lists 5,000 facts under 24 month headers, drives a JS scrub rail with a month pill, and runs a scripted scrub (four 3-second full-length sweeps, ease in and out) on four setups, measuring JS frame times (`requestAnimationFrame`) and main-thread frames (`CADisplayLink`). The facts come either from JS or from native in windows of 100 over the bridge. Rows are either a fixed height (`getItemLayout`) or variable (up to 4 lines).

**Simulator (iPhone 17 Pro, Release build, a Mac, so a best case):**

| Setup | First rows | JS dropped / worst | UI fps / late / worst | Skeleton rows shown |
|---|---|---|---|---|
| fixed + JS data | 116 ms | 0 / 18 ms | 60 / 0 / 17 ms | n/a |
| variable + JS data | 5 ms | 1 / 27 ms | 60 / 1 / 33 ms | n/a |
| fixed + native windows | 56 ms | 0 / 19 ms | 60 / 0 / 17 ms | 4% (50 fetches, p95 2 ms) |
| variable + native windows | 5 ms | 0 / 25 ms | 60 / 0 / 17 ms | 1% (11 fetches, p95 3 ms) |

Other numbers: one bridge round trip for 50 rows 0.2 ms (p95 0.3 ms); the whole 5,000-fact state as one JSON string, 15 ms to receive and parse; a substring search over 5,000 facts in JS, 2.8 ms.

**What this says:** a stock `FlatList` with a JS-driven rail (`scrollToOffset` on every frame, a month pill that changes state) held 60 fps over 5,000 facts through four full-length sweeps, with at most one late frame. Native windows over the bridge cost almost nothing (sub-3 ms), and only 1 to 4% of rows were skeletons during a very fast scrub. So the plan's fallback (a native rail view) and a different list library are not needed yet. Whole-state JSON at 5,000 facts is cheap too (15 ms), so section 9.3's windows are about growth (20,000+ facts), not today.

**Not yet measured:** the real phone. The phone (a 120 Hz iPhone 16 Pro Max) would not stay connected to this Mac during the session, so the device run is pending. The simulator is a best case: the real numbers will be worse, and 120 Hz is a tougher frame budget (8.3 ms). A scripted scrub also does not include a finger's touch events. Step 1 stays open until the phone run is done; run it with `scripts/deploy-device.sh --configuration Release --install` from `spike/river`, launch the app, wait about a minute, then copy `river-spike.json` from the app's Documents with `xcrun devicectl device copy from`. Afterwards redeploy `main` to put the real app back.

## 17. Sample facts (testing)

`npm run sample-facts` (`scripts/generate-sample-facts.mjs`, using `@faker-js/faker` with a fixed seed) writes `ThamesCore/Sources/ThamesCore/Resources/SampleFacts.json`: 5,000 facts over three years, about one in seven long enough to wrap, some names with accents for search. The file is committed, so the app builds without running the script. Settings > Memory > Sample facts turns them on; the Memory row then shows the count and the first sync takes about 8 seconds (50 pages, 150 ms each), so the "getting your facts" state can be seen.

## 18. Store measurements (SQLite)

Taken on a Mac with a throwaway test (not on the phone, so a best case), facts of about 100 characters, one in each month of a year:

| | 5,000 facts | 20,000 facts |
|---|---|---|
| Merge 100 facts (one committed write) | 5 ms | 5 ms |
| A window of 100 rows, from the start / from the end | 0.9 / 0.8 ms | 0.9 / 1.9 ms |
| Month sections | 1.8 ms | 5.1 ms |
| Reopen and count | 1.2 ms | 2.1 ms |
| Search, first keystroke, a word in every fact | 27 ms | 107 ms |
| Search, first keystroke, a rare word | 1.8 ms | 9.4 ms |
| Search, the next window of the same search | 0.8 ms | 1.0 ms |
| Database size | 1.4 MB | 5.6 MB |
| The old JSON file: decode / size | 7 ms / 0.75 MB | 30 ms / 3 MB |

The one slow case is a first-keystroke search for something nearly every fact contains (a single letter, a common word), because each candidate is checked for a word start in Swift. A rare word is fast and every later window is cached. If the phone is much slower than the Mac here, move the word-start check into SQLite with FTS5 prefix queries. Remeasure on the phone with the Watch (section 14, step 6).
