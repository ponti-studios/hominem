> Migrated from Thames on the 2027-01-01 rip-up (branch `feat/thames-migration-rip-up`). Thames bundle/story specifics below are superseded by Omiro (`com.pontistudios.hakumi`); treat device-workflow facts as still-valid where they don't name Thames targets.

# Voice turns (reply length + transcription failure)

## Reply length

# Reply length

Status: **proposed** (evidence gathered 2026-10-14; nothing built). Leans on principles 3 (calm: a reply
is never cut mid-sentence), 10 (the person is never the error handler) and 8 (honest: say what is
measured, not what is hoped).

## Problem

Charles chose **Brief** and the reply was cut off instead of being shorter. Today each length does two
things (`src/settings/replyStyle.ts`, mirrored in `ThamesCore/.../FileSettings.swift`): a sentence in the
system prompt, and a hard `max_output_tokens` (300, 1,200, 8,000). The model cannot see the cap. When it
ignores the sentence, or spends the budget thinking, the reply stops mid-sentence or never starts.
The cap is doing the length control, and it should only be a safety ceiling.

## Evidence (OpenRouter Responses API, the five reply models, 2026-10-14)

Brief, 300-token cap, today's prompt:

- `glm-4.7-flash` copies the length of earlier replies: after a long earlier answer it wrote 240
  words and was cut off at the cap. It does this in a fresh conversation rarely.
- Both `muse-spark-1.3` models always reason, and the reasoning counts against the cap: 297 of 300
  tokens went to reasoning, so the reply was empty. Four of four runs.
- `gpt-4.1-mini` finished but wrote 62 to 93 words for "one to three sentences" (30 to 35 seconds).
- `gemini-2.5-flash` was fine.

Standard (1,200 cap): one Muse run reasoned for 1,197 tokens and returned nothing; other runs fine.
Deep (8,000 cap): every model finished, at 1,000 to 2,900 words (the target is at least 1,600).

With the change below (Brief and Standard only; Deep got only the reminder, and a 12,000 cap in the test):

- Brief: Muse answers (20 to 28 words after 270 to 390 reasoning tokens); `gpt-4.1-mini` 34 to 43
  words; `gemini` 27 to 38. `glm` obeyed three of four runs and wrote 1,001 words in the fourth, where
  the 1,500 ceiling cut it mid-sentence. So a raised ceiling alone does not end the problem.
- Standard (3,000 cap): all models 329 to 424 words; one Muse variant reasoned for 2,337 tokens and still
  answered.
- Deep: no regression; GPT reached the target, GLM went from 1,014 to 1,924 words.

Sample sizes are small (four runs per model for Brief, two for Standard and Deep).

## Decision (proposed)

1. **The prompt sets the length; the cap is a ceiling nobody reaches.**
   - Each length prompt gets a number and "Earlier replies in this conversation do not set the length."
     Brief: "one to three short sentences, under fifty words".
   - The same one-line reminder is added to the end of the latest question, so it is the most recent
     instruction the model reads. The reminder is sent with the request only; it is never saved in the
     conversation or shown.
   - Caps: Brief 300 to 1,500, Standard 1,200 to 3,000, Deep stays 8,000. They leave room for models
     that reason before they speak.
2. **A reply is never spoken cut off.** If the stream ends because the cap was reached, the reply is
   trimmed back to its last complete sentence before it is spoken and saved. If nothing complete is
   left (a model that spent everything reasoning), the turn fails calmly with Try again, like any
   failed request, and says why in one line.
3. **No cut-off by word count.** Thames does not stop a reply that runs long but is still within the
   ceiling; that is the complaint, not the cure.

## Open questions

- The stream today treats `response.incomplete` like `response.completed` and drops the reason
  (`ResponsesStream.swift`). The reason is in `response.incomplete_details`; the stream must report it
  so step 2 can tell a cap from a normal finish.
- Muse reasons for 270 to 2,300 tokens before the first word. That delays speech and costs money, and
  is not measured in time yet. Candidates: lower `effort`, or take the Muse models out of the list.
- Is Brief at under fifty words right? GPT and Gemini wrote 27 to 43. A later "Fit to the question"
  setting (length follows the question) is a separate design.

## Progress

- [ ] Reword the length prompts and add the reminder (`replyStyle.ts`, `FileSettings.swift`, tests).
- [ ] Raise the caps.
- [ ] Report the stop reason from the stream; trim to the last complete sentence on a cap.
- [ ] A calm failure when nothing complete is left.
- [x] Measure time to first word for the Muse models (below).

- 2026-10-14: time to first word (API only, median of three questions): Muse Spark 1.3 3.4 s Brief and
  20 s Standard; Muse Spark Contributor 5.3 s and 18 s; the other models about 1 s. Candidates tested
  as replacements: `deepseek-v4.1-flash` (1.5 s), `muse-glimmer-30b` (1.0 s) and `gpt-6-luna` (0.8 s)
  were added to the list on 2026-10-15; the Muse Spark models stay for now. Glimmer always reasons
  (it refuses reasoning off) so it gets effort low like the Spark models, but only about 150 tokens.


## Transcription failure

# Transcription failure

Status: **built** (PR #89). Leans on principles 2 (say less, the dock never grows, a quiet dock has no
red), 3 (calm), 8 (honest) and 10 (the person is never the error handler, with the bend below).

## Problem

A recording can fail to transcribe (service down, bad connection). Sending it again by itself would
ask a service that is down over and over, so the app keeps the recording, says what failed, and waits.

## Decision (Charles, 2026-10-14)

The app does not retry a failed transcription by itself. It holds the recording on the phone and the
person chooses **Try again** or **Delete**. Nothing is sent until they choose.

### The design (option A2)

The dock keeps its 64 pt height and is locked on the failure while a recording is held:

- Left: a **Try again** button (the retry glyph, in the primary colour, where the orb sits).
- Middle: "Transcription failed." (the one place a sentence is kept, because the failure needs one).
- Right: the length of the saved recording, then a **Delete** trash (the only red in the dock).
- No row for the failed turn in the thread: the dock is the one place that says it.
- No swipe. Both choices are visible buttons. Every control has a VoiceOver label.

Options considered (kept in the design artifact): the orb retrying with a trash (A1), two icon buttons
(A2, chosen), a split dock (A3), tap to retry with a swipe to delete (A4), and earlier an error card on
the turn, a glass banner and a dock that grows into a card. The last three broke "the dock never
grows", which came from this work.

### Not built

- Typing a message instead. The app has no text input yet; when it does, the recording stays held until
  Try again or Delete (typing is a new turn, not a decision about the old one).
- A Watch design. The Watch shows its usual error, and a held phone turn is retried from the phone.

## Progress

- [x] Hold the recording; never retry by itself (ThamesCore: `held`, `TranscriptionFailed`).
- [x] Dock locked on the failure with Try again, length and Delete (`src/ui/dock/FailedDock.tsx`).
- [x] Tests: ThamesCore `TranscriptionFailureTests`, `src/ui/dock/FailedDock.test.tsx`.
