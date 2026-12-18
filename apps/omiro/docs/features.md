---
title: Omiro features
summary: Complete current feature set of the Omiro iOS app, grouped by product surface.
type: reference
status: active
owner: charlesponti
tags: [omiro, features, ios, watch]
related:
  - ./README.md
  - ./architecture.md
  - ./migration.md
updated: 2026-12-18
---

# Features

Everything below exists in Omiro today unless a section explicitly labels it as a limit or gap. Paths are relative to `apps/omiro/`.

## Accounts, access, and lifecycle

- **Email OTP sign-in:** hosted Hominem look-and-feel sign-in screen (`app/(auth)/index.tsx`) with email validation hints, six-digit code entry, resend countdown, change-email, and deep-link support for `verify?email=…&token=…`.
- **Native auth session:** `modules/hominem-auth-bridge` keeps the session cookie and exposes `getSession`, `requestOTP`, `verifyOTP`, `signOut`, `updateUser`, and `getCookie`. `AuthProvider` restores the session at launch, identifies the user to PostHog, and redirects through `resolveAuthRedirect`.
- **Post-auth destination:** defaults to `/(protected)`; `app/(protected)/index.tsx` sends you back to the last chat or note, or to a new chat on first run.
- **Profile:** settings edits the display name through `updateProfile`; the email is shown read-only.
- **Sign out:** server sign-out is attempted, local query cache + persisted cache + local store + task database + Spotlight index are cleared even if the request fails.
- **Device lock:** optional Face ID / passcode app lock (`hooks/use-app-lock.ts`) gates the protected shell and re-locks when returning from background. Optional screenshot/screen-capture prevention (`hooks/use-screen-capture.ts`) applies globally.
- **No account deletion in this release:** Settings shows the “Delete account” row with an alert explaining deletion is not available in this release (`components/settings/DangerZoneSection.tsx`).
- **Legacy local cleanup:** a one-time SecureStore-flagged cleanup clears old local-store data on boot (`services/auth/boot-legacy-data.ts`). There is no migration of old Thames conversations, settings, credentials, or history.
- **No sign-in hold leak:** `services/auth/sign-in-hold.ts` keeps the auth screen stable while session/login state settles during verification.

## Navigation, shell, and inbox

- **Drawer-first information architecture:** `components/navigation/side-drawer.tsx` wraps the whole stack; there is no root tab bar. The drawer contains search, **New chat**, **New note**, pinned items, recent chats, recent notes, **See all chats/notes**, Settings, Health, and Tasks.
- **Resume last thread:** `app/(protected)/index.tsx` reopens the last chat/note; thread detail routes write `lastThread` (`services/navigation/launch-state.ts`).
- **Chat-first blank state:** home/new chat shows a time-of-day greeting and composer (`components/home/NewChatScreen.tsx`, `NewChatGreeting.tsx`).
- **All chats / all notes:** paged FlashList lists (`components/inbox/InboxTabScreen.tsx`, `services/inbox/use-inbox-stream-items.ts`) with pull-to-refresh, incremental paging while searching, row entry animation, and search filtering by title/preview words (`components/inbox/stream-rows.ts`).
- **Numbered notes index:** the All notes list styles rows as a numbered contents page (`InboxStreamItem` `number` prop, `noteRow`/`noteNumber` styles), while note previews remain readable.
- **Inbox search:** search from the drawer opens the All chats screen with search focused; side drawer search and chat message search are separate surfaces.
- **Pinning:** long-press a drawer row or use chat/note menus to pin or unpin chats and notes; pinned items are shown in their own drawer section and share the server sidebar query (`services/inbox/use-sidebar.ts`).
- **Swipe actions:** inbox rows support Mail-style swipe to archive a chat or delete a note with confirmation and optimistic removal (`components/inbox/InboxStreamItem.tsx`).
- **Archived chats:** Settings → Archived chats (`app/(protected)/chats/archived.tsx`, `hooks/useArchivedChats.ts`) lists chats archived from the chat actions menu.
- **Offline awareness:** chat screens show an offline banner; note editor shows offline save state and retries when reconnecting; tasks are fully local-first.
- **Reduced motion and theming:** `useReducedMotion` swaps animation springs/fades for instant transitions; `services/system/appearance.ts` applies Auto/Light/Dark globally including system glass; all UI uses the shared theme tokens from `components/theme`.

## Chat

- **Conversation list and detail:** `components/inbox/ChatScreen.tsx` displays the title, streaming transcript, message rows, composer dock, and chat-specific controls.
- **Streaming replies:** chat runs through `@hominem/chat/client` over XHR (`services/chat/use-chat-generation.ts`), renders AG-UI events, paces word/phrase reveal, keeps live streaming text outside React Query for cheap updates, and supports reconnect/replay checkpoints (`services/chat/chat-generation-checkpoint.ts`, `services/chat/live-turn-store.ts`, `streaming-text-store.ts`).
- **New chat start:** `useStartChat` creates a chat and streams the first turn, with generation handoff to the chat screen (`services/chat/use-start-chat.ts`, `generation-handoff.ts`), title normalization, and idempotent retry under the same generation id.
- **Message sending and retries:** `useSendMessage` adds an optimistic user message, runs generation, exposes failed-retry UI (`ChatGenerationFailedBar`), restores a failed message for editing, and reuses the original generation id on ambiguous retry. `useSendMessage` accepts a caller-owned `generationId` for idempotent Watch turns.
- **Reply steering:** while a reply runs, the composer offers **Queue next**, **Undo queue**, **Steer now**, and **Stop** (`components/composer/useReplySteering.ts`, `ReplyControls.tsx`). Steering cancels the active stream and hands the queued text to the normal send path.
- **Generation controls:** stop/cancel reply, stopping indicator, thinking/writing/queued state, retry, edit failed message, and dismiss failure bar.
- **Chat settings sheet:** per-chat choices for response length (brief/standard/deep), reply style, and reply model, with live reply-model prices cached in MMKV (`components/chat/chat-settings-sheet.tsx`, `chat-reply-prefs-section.tsx`, `hooks/use-chat-reply-prefs.ts`, `hooks/use-chat-response-length.ts`, `services/chat/reply-model-prices.ts`).
- **Reasoning:** assistant reasoning is available in a sheet (`components/chat/chat-reasoning-sheet.tsx`, `chat-message-reasoning.tsx`).
- **Tool calls and approvals:** tool calls render as steps; a pending confirmation shows an approval card with **Approve** / **Skip**, and approved/rejected/running/failed states are visible (`components/chat/chat-message-tool-calls.tsx`, `chat-tool-approval.tsx`, `services/chat/use-tool-call-respond.ts`). Sending is blocked while awaiting approval.
- **Message actions:** copy, speak/stop (when audio exists), share as `.txt`, edit user messages, regenerate assistant replies, and delete active messages (`components/chat/chat-message-actions.tsx`, `hooks/use-message-actions.ts`, `services/chat/use-edit-message.ts`, `use-regenerate-message.ts`).
- **Spoken replies and playback:** audio responses stream as speech chunks or play stored reply audio; playback supports toggle pause/resume, stop, replacing the current reply, auto-play of spoken replies, and reports how much was heard back to the API (`components/media/audio-playback.service.ts`, `services/chat/use-speech-heard-reporter.ts`).
- **Chat actions menu:** Search messages, Show/Hide debug metadata, Export chat, Chat settings, Sources, Create note, Pin/Unpin, Archive (`components/chat/chat-actions-menu.tsx`, `conversation-actions.model.ts`).
- **Chat search:** server-side message search with dedicated bar and result count (`hooks/use-chat-search.ts`, `components/chat/chat-search-bar.tsx`).
- **Chat sources:** attach notes to a chat so they stay in context for every reply; add/remove/search notes from the Sources sheet (`services/chat/use-chat-sources.ts`, `components/chat/chat-sheet-pages.tsx`).
- **Export chat:** exports the conversation as a Markdown file with title/date and **You** / **Omiro** turns, then opens the share sheet (`services/chat/export-chat.ts`; single-chat UI uses `exportChat`).
- **Create note from chat:** builds a truncated transcript/title proposal and opens the new note editor, which asks the API to write a short summary note (`components/chat/build-note-draft.ts`, `services/notes/chat-note-seed.ts`, `hooks/use-chat-note-draft.ts`). The draft has writing placeholder and retry state.
- **Auto-title and archive:** default chat title is derived from the first user message; archiving optimistically removes from inbox/list and moves to Archived chats (`services/chat/use-chat-title.ts`, `use-chat-archive.ts`).
- **Debug metadata:** optional message debug details toggle from the conversation actions menu.
- **Drafts and resume:** per-chat drafts are stored in MMKV and restored on reopen (`services/navigation/launch-state.ts`); the last thread is resumed on launch.

## Composer, attachments, and voice

- **Unified composer:** used for inbox capture, new chat, and chat reply modes (`components/composer/Composer.tsx`, `composer.types.ts`); layout switches between one-line toolbar, wrapped/stacked toolbar, expanded tall editor, attachment row, steering controls, and voice panels.
- **Text and attachments:** supports picking multiple photos from the library and taking a photo with the in-app camera (with an optional save-to-camera-roll prompt), uploading each through the storage upload path, and showing upload progress/errors (`components/composer/ComposerContext.tsx`, `ComposerAttachButton.tsx`, `components/media/camera-modal.tsx`, `services/files/use-file-upload.ts`). The upload helper enforces the shared storage MIME, size (10 MB per file), and count limits; the current composer picker selects images only.
- **Scan text from photo:** picks an image and runs on-device Vision OCR, appending recognized text to the composer (`services/system/scan-text.ts`, `modules/omiro-system`).
- **AI enhance:** **Enhance** opens a sheet with Fix/Shorten/Expand/Bullets presets or a custom instruction and replaces the composer draft (`components/composer/useComposerActions.ts`, `app/(protected)/enhance-sheet.tsx`, `services/ai/use-text-enhance.ts`). Notes have an inline enhance tray with undo.
- **Voice dictation / voice chat:** mic button records audio with permission check, keep-awake, pause/resume, cancel, and stop. In chat/new chat a spoken transcript is sent directly as a turn with `responseModality: 'audio'`; in notes it stays in the editable draft (`components/composer/useVoiceComposerInput.ts`, `hooks/useVoiceRecorder.ts`, `components/media/audio.service.ts`). No dedicated Retry action in voice mode; a new recording is the retry.
- **Live on-device transcript:** while recording, `useLiveTranscript` warms and starts Parakeet live transcription and streams partial words into the recording panel (`components/composer/useLiveTranscript.ts`, `modules/voice-transcriber`).
- **Final transcription and cleanup:** `services/voice/transcribe-recording.ts` uses on-device speech recognition; after transcription, the draft/chat text is passed through background voice cleanup (`services/ai/use-voice-cleanup.ts`) unless the transcript is sent directly. Empty speech reports a clear “nothing caught” error and removes the temporary recording. Transcription failure deletes the temporary recording (not yet a durable phone-voice outbox; see [Migration](./migration.md)).
- **Voice UI:** shared `VoiceOrb` from `@thecharlesponti/waveform-react-native` renders listening/thinking/speaking states in `VoiceRecordingPanel` and `VoiceDock`; recording panel shows elapsed timer, pause/resume, stop/send, cancel, live transcript, and transcribing orb.
- **Speech playback dock:** when a reply is speaking, the dock shows the orb, “Speaking…”, and a stop button; while transcribing/cleaning it shows “Thinking…”. Pause/resume is available through the Watch bridge and audio service; the chat speaker button toggles playback.
- **Speech model management:** Settings can show/download/remove the optional ~220 MB Parakeet on-device speech model, shared with Thames in the `group.io.ponti.speech` App Group (`components/settings/SpeechModelRow.tsx`, `modules/voice-transcriber`).

## Notes

- **Notes list:** All notes uses the same searchable paged list as chats, with numbered contents-style rows; the drawer shows recent notes and pinned notes.
- **Editor:** live-markdown note editor with title/body inputs, preview toggle, automatic title focus for blank notes, and route-session stability when a new note gets its server id (`components/inbox/NoteScreen.tsx`, `components/notes/*`, `hooks/use-note-editor.ts`).
- **Live markdown and preview:** body uses `@expensify/react-native-live-markdown` with custom heading/code/blockquote/syntax styling; Preview renders Markdown via `react-native-markdown-display`, with an empty-preview state.
- **Formatting toolbar:** always-visible Bold, Italic, Heading, Bullet list, Checklist; More row for Strikethrough, Inline code, Blockquote, Numbered list, Indent, Outdent, plus dismiss keyboard (`components/notes/NoteToolbar.tsx`, `components/notes/note-formatting.ts`, `hooks/use-note-formatting.ts`).
- **Autosave:** 600 ms debounced saves, flush on background/unmount, save status dot (Saving/Saved/Offline/Not saved), retry on reconnect, 404 handling, and server-freshness vs local-draft protection (`components/notes/SaveStatusDot.tsx`, `hooks/use-save-indicator.ts`, `hooks/use-save-retry.ts`, `services/notes/use-note-query.ts`).
- **Character limit and metadata:** 50,000-character body cap with remaining-character warning near limit; dateline, word count, read time, and save status (`NoteScreen`).
- **Attachments:** existing note files (including images) are listed with a detach action; the composer can attach images to a new note.
- **AI enhance:** inline Enhance tray with presets/custom instruction, replaces body, and offers an 8-second Undo (`InlineEnhanceTray`, `NoteScreen`).
- **Chat-to-note and note-to-chat:** **Create note** from chat opens a new note pre-titled and fills the body from the API note generator with retry; **Start chat** saves the note, opens a new chat with “Let’s talk about this note.”, and attaches the note as a chat source (`hooks/use-chat-note-draft.ts`, `NoteScreen`).
- **Note actions menu:** Pin/Unpin, Enhance, Start chat, Export as PDF, Delete (`ActionMenu` in `NoteScreen`). Export renders markdown + title to PDF on-device and opens the share sheet (`services/system/note-pdf.ts`, `modules/omiro-system`).
- **Empty/loading/error states:** note placeholders, load-error retry, missing-note state, delete confirmation, and `EmptyState` UI.
- **Auto-resume:** last note is saved as the resume target and reopened at launch (`launch-state.ts`).

## Tasks, reminders, and time planning

- **Product shape:** Tasks answer “what should I do now?” (`components/tasks/task-time.ts` header). A task has title, optional notes, optional day/time (`startAt`/`dueAt`), and optional location; there are intentionally no tags, lists, priority, subtasks, recurrence controls, or completed archive in the app UI.
- **Local-first task store:** tasks live in SQLite (`omiro-tasks.db`) with a durable outbox; `TaskSyncProvider` pushes local ops then pulls server changes on launch, foreground, reconnect, and after changes (`services/tasks/sync/*`, `services/tasks/TaskSyncProvider.tsx`). Offline creates/edits/completes/deletes queue safely; failed server ops are marked and block subsequent ops for that task.
- **Tasks screen:** `components/tasks/TasksScreen.tsx` shows **Carried over**, **Today**, **Upcoming** (next seven days capped at three rows with “+N this week”), and one **To place** inbox row. No overdue count/red state; missed tasks roll into Today as carried over. Today’s completed count keeps an empty Today reading as done.
- **Task detail sheet:** completes/reopens, deletes with confirmation, shows date/time/duration/location/list chips and notes, and offers **Move** and a per-task command box (`components/tasks/TaskDetailSheet.tsx`).
- **Move sheet:** moves a carried-over/task to Tomorrow, Saturday, Next Monday, or a picked day while preserving time/block length (`components/tasks/MoveSheet.tsx`, `moveToDayPatch`).
- **One Thing triage:** `app/(protected)/(tabs)/tasks/place.tsx` walks undated tasks one at a time with Today/Tomorrow/This weekend/Next week/date picker, **Turn into note**, **Drop**, **Leave it for later**, and “Still want this?” stale prompt after 14 undated days.
- **Task command box:** `TaskCommandBox` sends one sentence to `POST /api/tasks/command` to add, edit, query, complete, delete, or undo task changes. Shows answer/receipt cards with Undo, asks which task when ambiguous, confirms deletes, supports offline fallback “Add as written” plain task (`components/tasks/TaskCommandBox.tsx`, `services/tasks/use-task-command.ts`, `services/tasks/use-time-block-parse.ts`).
- **Task detail and move:** tapping a row opens the detail sheet with complete/reopen, move, delete, notes/date/location/list chips, and a task-scoped command box. There is no separate manual task editor form; new and changed tasks are created through the command box or natural-language time sheet, with offline fallback adding the typed text as a plain task. A task's time is stored as `startAt` for the start of a block, `dueAt` for a deadline/block end, or day-only midnight for no-time tasks (`services/tasks/task-types.ts`, `components/tasks/TaskDetailSheet.tsx`).
- **Local reminders:** dated tasks schedule local notifications (time block at start, single time at time, day-only at 09:00), capped at 60 scheduled; reminders include **Done** and **In an hour** snooze actions (`services/tasks/notifications/*`). Permission is requested when placing a future task.
- **Morning brief:** optional daily 08:00 notification for up to the next three mornings that have open tasks, listing count + first few titles; managed from Settings (`services/tasks/notifications/morning-brief.ts`, `use-task-reminders.ts`).
- **Reminders import:** one-time prompt on Tasks imports Apple Reminders (with permission) into local tasks and removes imported reminders after server acceptance; can choose start fresh; syncs store-change events (`services/tasks/import/reminders-import.ts`, `modules/reminders`).
- **Natural-language time/calendar sheet:** the composer **Plan** action opens `app/(protected)/time/[source]/[id].tsx` backed by `useTimeComposer` and `resolveTimeRequest`. It sends only the user’s text to the cloud parser and uses on-device EventKit to:
  - add a task (draft editor with title, when, location search via Apple geocoding, and optional calendar event creation for timed blocks),
  - add/edit/cancel calendar events (native EventKit editor or draft; ambiguous event title asks which event),
  - search the calendar for a time range,
  - find open time slots across calendar events and task time blocks, with `Pick` openings.
- **Time sheet editing:** draft UI supports title/time/when picker, deadline date picker, location search suggestions, participants display, Not now/confirm; native calendar editor returns saved/cancelled/deleted (`components/time/*`, `services/calendar/calendar-event-gateway.ts`, `modules/on-device-ai`).
- **Siri/Shortcuts/quick actions for Tasks:** Add Task intent opens `task?add=…` pre-filling the task command box; quick action `omiro.new-task` opens `task/add` (`modules/omiro-intents`, `app/+native-intent.ts`).

## Health

- **Dashboard:** `HealthDashboardScreen` shows next upcoming visit hero (date/time, doctor, specialty), active symptoms with pain badges, kitchen stock summary, and links to Body, Medication, Kitchen, Symptoms, Appointments, with pull-to-refresh and error notice.
- **Symptoms:** add symptom by name; active list; resolved count expandable; symptom detail with 1–10 pain scale (colored tones), notes, save status, resolve/reopen, remove with confirmation (`SymptomsScreen.tsx`, `SymptomDetailScreen.tsx`, `services/health/use-health-symptoms.ts`).
- **Appointments/visits:** add visit with doctor, specialty, date/time, location; list upcoming and past, swipe to remove with confirmation; toast/notice handling (`AppointmentsScreen.tsx`, `NewAppointmentScreen.tsx`, `services/health/use-health-appointments.ts`).
- **Medication:** dose supply calculator (supply ÷ dose per unit → full doses + leftover, input validation) (`MedicationScreen.tsx`, `health-tools.ts`).
- **Kitchen:** Stock tab lists items with quantities/units and out-of-stock badge; New item / item sheet supports units g/ml/each/packs, stepper/typed amount, restock vs count; Meals tab logs a meal by tapping stock and entering used amounts with stock deduction/undo; single-owner server persistence (`KitchenScreen.tsx`, `KitchenStockSheet.tsx`, `KitchenMeals.tsx`, `use-health-kitchen.ts`, `use-kitchen-save.ts`).
- **Apple Health (Body):** Body screen shows weight summary/latest, weekly delta, weight sparkline (SVG), recent workouts with duration/distance/calories, connect/sync/error states. Read-only HealthKit sync pages weights/workouts oldest-first in batches of 500 with 7-day overlap, upserts by HealthKit sample UUID, and auto-syncs when Health/Body opens (`BodyScreen.tsx`, `services/health/healthkit-sync.ts`, `use-healthkit.ts`, `modules/omiro-health`). The app never writes to Health; HealthKit hides read denial so denial looks like empty history.
- **Health data boundary:** symptoms, visits, and kitchen data are stored server-side under the user's account; standalone Health app data is not migrated. Web `/health` is not part of this Omiro doc set.

## Settings, usage, and account surfaces

- **Settings sheet:** `app/(protected)/settings/index.tsx` presents Account, AI usage, Privacy, Preferences, Connections (Telegram), Health link, Chats (Archived chats), About, and Danger zone.
- **Account identity:** avatar initials, editable name with save/saved/error state, email display.
- **AI usage:** monthly plan usage meter (tokens used/limit, percent used, over-limit state, resets date), unlimited state, from `useMonthlyUsage` (`components/settings/UsageSection.tsx`, `services/usage/use-usage-query.ts`).
- **Privacy:** Face ID/passcode app lock and Prevent screenshots toggles.
- **Preferences:** Appearance Auto/Light/Dark chips, Morning brief toggle (requests notification permission when enabled), Better transcription model row (download/remove/progress/status).
- **Connections:** Telegram bot section checks server connection availability/configured state, opens Telegram link URL, copies account ID when server setup is needed, confirms unlink, and shows privacy disclosure (`components/settings/TelegramSection.tsx`).
- **Health shortcut:** Settings row opens the Health dashboard.
- **Archived chats:** row opens archived chats list.
- **About:** app version/build and update state (latest build / updated date / development build) from `expo-application` + `expo-updates`.
- **Danger zone:** Sign out confirmation; Delete account explains not available in this release.

## System integration, notifications, and shortcuts

- **Deep links:** `app/+native-intent.ts` rewrites `hakumi-dev://`/`hakumi://` paths and system-intent paths: `note/add`, `task/add` or `task?add=…`, `time/task/...`, `time/event/...`, `chat/<id>`, `chat?seed=...`, `notes/<id>`, `focus/<id>` → note, `account` → settings, `verify?...` → auth code step.
- **Home Screen quick actions:** New Chat, New Note, New Task (`UIApplicationShortcutItems` in `app.config.js`, routed by `modules/omiro-system/ios/OmiroSystemLinks.swift`).
- **Spotlight:** chats/notes on screen are indexed into Core Spotlight with kind+id identifiers and title/preview/updatedAt; archived/deleted items and sign-out remove entries; tapping a result opens the thread (`services/system/spotlight.ts`, `OmiroSystemAppDelegateSubscriber.swift`).
- **App Intents / Shortcuts / Siri:** `modules/omiro-intents` provides **Add a Note**, **Start a Chat**, **Ask Omiro** (question `chat?seed=…`), and **Add a Task** (title `task?add=…`), with App Shortcuts phrases. `AddNoteIntent` donation is called after creating a note.
- **Local notifications:** task reminders and morning brief use `expo-notifications` with the `withLocalNotificationsOnly` plugin; notification actions handle Done and Snooze on task reminders (`services/tasks/notifications/*`).
- **Calendar:** EventKit access via `OnDeviceAI` supports reading summaries, presenting native event/draft editors, editing with this/future scope, deleting, matching events, and computing openings that account for task busy blocks (`modules/on-device-ai/ios/*`).
- **Reminders:** EventKit Reminders module supports full CRUD + completion and store-change events for import sync (`modules/reminders`).
- **HealthKit:** read-only weight/workout authorization and paged queries (`modules/omiro-health`).
- **Speech/transcription:** on-device Parakeet/speech recognition with model download/delete/warm, live partial transcripts, file transcription, permission status, and shared App Group model storage (`modules/voice-transcriber`, `services/voice/transcribe-recording.ts`).
- **Telegram bot:** the bot is configured server-side; Omiro only manages the account connection/unlink surface described in Settings. There is no SMS, phone-call, or email-compose integration in this app.

## Watch

- **Watch app (OmiroWatch):** ported SwiftUI orb-centric UI (`apps/omiro/watch/OmiroWatch/WatchHome.swift`, `OmiroWatchApp.swift`) with:
  - launch check orb and unconfirmed/last-seen state,
  - one-orb control for **Start talking**, **Stop and send**, **Interrupt**, **Retry send / Try again**,
  - listening/recording, cancel pill, thinking ring with five stages (transcribing/thinking/responding/voicing/playing), speaking/pause-resume state, error/delivery notices,
  - conversation pill and switcher (between turns only), conversation switch confirmation banner,
  - Watch microphone recording with haptics, durable clip save, file transfer to phone, retry delivery, phone command handling,
  - Siri/Action Button `Talk to Omiro` Watch App Intent (`WatchTalkIntent.swift`) that starts listening.
- **Phone bridge:** `modules/watch-bridge` activates WatchConnectivity, publishes status snapshots via application context + live messages (link state derived from WCSession), forwards commands with conversation/turn ids, copies incoming `voice-turn` files to durable storage under `Omiro/PendingWatchRecordings`, acknowledges/rejects, dedupes by turn id, recovers pending files once per process when JS attaches, and exposes `completeRecording`/`endProcessing` (`ios/OmiroWatchBridgeModule.swift`).
- **JS bridge:** `services/watch/watch-bridge-provider.tsx` mounts in the authenticated shell, publishes active chat/recent conversations/generation/recording/playback/error status, handles toggle-pause, stop-phone-recording, interrupt-and-record, new/switch conversation, and routes transcribed Watch clips to the open chat or new chat. `useWatchTranscriptSender` keeps the queue entry and durable clip until chat send succeeds, retries failed sends with bounded exponential backoff (5 attempts, 1s→8s), uses the Watch turn UUID as the generation id for idempotent existing-chat/new-chat sends, and dedupes queue entries by id (`services/watch/*`).
- **Watch target generation:** `plugins/withWatchApp.js` copies Watch sources into the generated `ios/` project, creates `OmiroWatch` (`<bundleId>.watchkitapp`, watchOS 10.0), links `WatchLinkModel`, `WatchDecision`, `WatchRuntime`, `WatchPresentation`, `VoiceTelemetry`, adds the `OmiroDev → OmiroWatch` target dependency, and embeds `OmiroWatch.app` under `Watch`. `app.config.js` registers the plugin; `tests/scripts/native-hash.sh` includes Watch sources and `packages/thames-core`.
- **Watch current gaps:** no widget/complication extension target; no physical paired-Watch evidence yet; Watch recording files are recovered on phone relaunch but the in-memory transcript queue and phone-side manual retry/discard UI are not yet a fully durable outbox; Watch Siri/Action Button intent is present in source but not yet verified on hardware.

## Current limits and not-yet-built items

- **Phone voice durability:** `useVoiceComposerInput` deletes a temporary recording after transcription failure/no speech; there is no persisted outbox for new phone voice turns, no manual retry/discard queue for failed voice submissions, and no persisted outbox for note edits. Task changes are the only durable offline outbox today.
- **No old Thames data migration:** conversations, settings, credentials, Keychain entries, speech-pack history, and standalone Health data are not imported.
- **Billing boundary:** Omiro account billing/generation/speech is the only production path. The legacy Thames direct-provider engine, per-user OpenRouter credential, budget/spend ledger, and parallel history paths are intentionally not ported; Omiro has an account usage meter only.
- **Memory:** `services/memory/memory-format.ts` and `services/memory/memory-river.ts` are ported helpers with tests, but no memory screen currently consumes them.
- **Watch widget/complication/Siri scope:** widget/complications are not included; Watch Action Button/Siri and phone App Intents are present but the final approved capability list still needs explicit confirmation and device validation.
- **Health limitations:** Apple Health sync is read-only, has no background delivery (syncs on open), never deletes server-side observations when Health samples disappear, and does not write back to Health. Kitchen is single-owner. Standalone Health data is not migrated.
- **Tasks limitations (deliberate):** no tags, custom lists, priority, subtasks, recurrence controls, bulk reschedule, all-tasks view, sort/filter, or completed archive in Omiro; offline task command box falls back to plain local task creation instead of server command parsing.
- **Notes limitations:** note body limit is 50,000 characters; pending saves retry while the screen/app is alive but are not persisted across a process kill.
- **No account deletion** in this release; the settings row only explains that.
- **Platform scope:** iOS only (`platforms: ['ios']`); there is no Android or web product build, despite some shared Expo web-compatible pieces. Omiro's production release path is local macOS build + TestFlight, not the paid EAS cloud workflow.
- **Startup splash:** a fresh simulator build previously stayed on splash after launch/relaunch; cause is still unverified (see [Migration](./migration.md)).
