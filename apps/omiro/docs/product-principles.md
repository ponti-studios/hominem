> Migrated from Thames on the 2027-01-01 rip-up (branch `feat/thames-migration-rip-up`). Thames bundle/story specifics below are superseded by Omiro (`com.pontistudios.hakumi`); treat device-workflow facts as still-valid where they don't name Thames targets.

# Product principles

Status: **draft, inferred.** Rules gathered from what Charles has asked for and corrected while building Thames, written down so a PRD or design can be checked against them. They follow from `docs/THESIS.md`. When Charles says something different in the moment, that wins and this file is updated. Detailed code and copy rules live in the `chase-review` skill; design rules live in the `design-style-rules` skill. This file is about the product. The `product-principles` skill is the short checklist of these for design work; keep it in step with this file.

Each principle: the rule, why, and how to apply it. Use them as a checklist: a design or PRD should say which principles it leans on and where it makes a trade.

## Experience

### 1. One tap to start; voice first
Starting to talk never needs more than one tap. Anything that can be said should not need a form.
- *Apply:* a new feature starts from the orb or a quiet row in Settings, not a new screen of choices.
- *The person starts and ends every turn (Charles, 2026-10-15):* Thames never opens the microphone by itself (no listening after a reply, no wake word) and never decides the person has finished talking (no silence detection, no timeout that ends or sends a turn). People with ADHD or who are autistic often pause for a long time to think and then keep going; an app that guesses they are done cuts them off. Starting is a deliberate act (a tap, the Action button, Siri, the Watch, a headset press) and so is stopping. Help the person start without the phone in hand; never remove the act of starting.

### 2. Say less
Hints are one line. A state that colour or an icon already says has no subtext. Prefer a symbol to a word, with the word kept for accessibility.
- *Apply:* cut copy first. Counts appear in one place (the status card).
- *The dock never grows (Charles, 2026-10-14):* the bottom dock keeps one height (64 pt) in every state. A state that needs more (an error with two choices) is solved inside that height with icons, not by growing the dock.
- *Icon buttons (Charles, 2026-10-14):* every round icon button is a tinted background plus a border in a lighter shade of the same colour, never a bare fill, and buttons in one row are the same size.
- *A quiet dock has no red (Charles, 2026-10-14):* no red edge, border, glow or accent on the dock at rest. A failure shows in the dock's shape (an icon), not in colour; red may appear only behind the dock while it is slid.

### 3. Calm, never alarming
No service is "No service", not "Failed". Waiting is a state with its own shape, not a spinner and a warning. Red is for real failures.
- *Apply:* every new state gets calm wording, and a no-service version.

### 4. It feels physical
Motion follows the finger and has weight (spring, overshoot, settle). Haptics mark real boundaries. Reduce Motion always has a calm path. Performance is part of design: 60 fps or it is not done.
- *Apply:* a PRD for an interaction lists its motion, haptic and Reduce Motion behaviour, and a frame-rate target measured on a device.

### 5. Differentiated, not conventional
When the standard pattern is the obvious one, look for the version that is better by taste or technology before settling. Keep the wide options in the feature page's "Options considered" section; they become later phases, not waste.
- *Apply:* three radically different options before any build (design first).

## Trust and ownership

### 6. You own what it knows
Memory is off by default, visible, deletable, and any removal can be undone briefly. Nothing is learned or stored that the person cannot see and remove.
- *Apply:* a feature that adds data about the person must have a place to see it and delete it, and a clear off switch.

### 7. Private by construction
Keys and secrets stay out of the repo and out of builds that should not carry them. Data on the phone is protected, excluded from backups where it should be, and cleared on sign-out. Searching your own facts does not send the query anywhere.
- *Apply:* say where each piece of data lives and who can read it. Reporting to a third party (Sentry) carries only content-free events, is on for TestFlight and off for the App Store until switched on, and is shown in full before a report is sent (`docs/OBSERVABILITY.md`).

### 8. Honest
The app and the canvas show only what is real. No invented content, no counts the app cannot know, no states the app cannot reach. Costs are visible, tucked behind a small control.
- *Apply:* if a design shows it, the app can show it today, or the board is labelled `[Not built]`.

## Resilience

### 9. Works without service
What is on the phone shows at once and works offline. Sync happens quietly behind it. Anything saved while offline is kept and sent later.
- *Apply:* a screen draws from local data first; the network only refreshes it.

### 10. The person is never the error handler
Retries, syncing and reconciling are the app's job. A failure keeps what the person has and tries again later, without asking.
- *Bends (Charles, 2026-10-14):* when a request to the service fails (a transcription, for now), the app does not send it again by itself. A service that is down would be asked over and over. It keeps the recording, says what failed, and waits for Try again. Waiting for service that is known to be missing is unchanged: nothing is sent, so nothing is asked.

## How we build

### 11. Design first, then code
Three radically different options, the person chooses, the built screens show only the chosen design, then code. Options stay in the feature page's "Options considered" section.

### 12. Small, shippable steps, carried all the way
Each step is a branch, a PR, review, merge and, for app changes, a build on both devices. No half-finished work left open.

### 13. Native where it matters, simple elsewhere
Swift owns audio, storage, sync and decisions that must be right; React Native draws the state. Untrusted data is checked at the boundary. Prefer fewer dependencies and one pattern everywhere.

### 14. Teach as we go
Swift code carries short teaching comments for a TypeScript reader; the course and blog explain the why. Understanding is part of the product of building it.

## How to use these in a PRD

A PRD names the principles it leans on and any it bends, and answers its open questions with them. Example: `docs/prd/memory-river.md`, section 13.
