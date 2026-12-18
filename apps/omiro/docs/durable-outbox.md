---
title: Durable outbox
summary: Implemented isolated, pluggable durable outbox that protects new voice and Watch turns through capture, delivery, recovery, retry, and discard.
type: architecture
status: active
owner: charlesponti
tags: [omiro, outbox, voice, watch, durability, design]
related:
  - ./architecture.md
  - ./migration.md
  - ./features.md
updated: 2026-12-18
---

# Durable outbox

The outbox is a **generic container**, not a chat or voice feature. It owns durable state, ordering, retries, recovery and asset cleanup. Features plug in handlers that know what an operation means. The container has no imports from chat, voice, Watch, React Native, or Expo UI code.

The first two plug-ins are:

- `phone-voice-turn`: capture a voice recording, transcribe it if needed, and submit it as a chat turn.
- `watch-chat-turn`: hold a Watch recording/clip reference and target, transcribe it if needed, and submit it to the same chat path.

**Delivery means the chat server has durably accepted the user turn** (the generation id exists and the user message is owned by the account). It does not mean the assistant reply has finished streaming; reply streaming remains owned by the existing chat generation/checkpoint and handoff path.

## Container and plug-in boundaries

```mermaid
flowchart LR
  subgraph Features["Feature plug-ins (own domain logic)"]
    PV["phone-voice-turn<br/>capture recording · transcribe · chat submit"]
    WV["watch-chat-turn<br/>clip ref · target · transcribe · chat submit"]
    CT["shared chat-turn adapter<br/>send/start/reconcile by generationId"]
  end

  subgraph Container["Outbox container — isolated core"]
    API["Public facade<br/>enqueue · retry · discard · clearAccount<br/>resume · subscribe · snapshot"]
    Worker["Orchestrator / worker<br/>lanes · leases · backoff · dedupe"]
    Recovery["Recovery<br/>expired/foreign leases → reconcile"]
    PluginPort["OutboxPlugin port"]
    StorePort["OutboxStore port"]
    AssetPort["AssetStore port"]
    RuntimePort["Clock · wake signal · logger ports"]
  end

  subgraph Adapters["Platform adapters (composition root)"]
    SQL["SQLite adapter<br/>omiro-outbox.db"]
    Files["File asset adapter<br/>Application Support/Omiro/Outbox"]
    Life["NetInfo / AppState foreground wake"]
  end

  subgraph Existing["Existing app services"]
    Chat["ChatClient / RPC<br/>/stream · /start-stream · generation lookup"]
    Bridge["OmiroWatchBridge<br/>native pending clips · complete/discard"]
    Auth["AuthProvider<br/>accountId · sign-out cleanup"]
    UI["UI projection<br/>pending · retrying · needs action · retry/discard"]
  end

  PV --> API
  WV --> API
  UI --> API
  Auth --> API
  API --> Worker
  Worker --> PluginPort
  PluginPort -.->|"execute / reconcile / cleanup"| PV
  PluginPort -.->|"execute / reconcile / cleanup"| WV
  PV --> CT
  WV --> CT
  CT --> Chat
  WV --> Bridge
  Worker --> StorePort --> SQL
  API --> AssetPort --> Files
  Worker --> RuntimePort --> Life
  Worker --> Recovery
```

### Isolation rules

- **Core container owns:** durable rows, per-account scoping, dedupe by idempotency key, ordering lanes, claiming/leases, retry backoff, crash recovery, discard, asset retention/cleanup, and subscriber snapshots.
- **Plug-ins own:** payload schema/version, domain stages inside the payload, how to execute, how to reconcile an ambiguous result, and side effects after delivery or discard (for example, acknowledging a Watch clip).
- **Adapters own:** platform APIs only. The core can run against in-memory adapters in tests and SQLite/file adapters on device.
- **Features do not write outbox tables or the outbox asset directory directly.** They call the facade and observe snapshots. This keeps the container replaceable and keeps feature logic out of recovery code.
- **One container database and one asset root** are owned by the outbox (`omiro-outbox.db` and the app-owned `Omiro/Outbox` directory). It is separate from `omiro-tasks.db`, which has its own task-specific outbox.

## Core contracts

```ts
type OutboxState =
  | 'queued'
  | 'in_flight'
  | 'waiting_retry'
  | 'needs_reconcile'
  | 'needs_attention'
  | 'delivered'
  | 'discarding';

interface OutboxRecord<TPayload = unknown> {
  id: string;
  accountId: string;
  kind: string;
  idempotencyKey: string;
  orderingKey: string;
  payloadVersion: number;
  payload: TPayload;
  state: OutboxState;
  attempts: number;
  nextAttemptAt: number | null;
  leaseOwner: string | null;
  leaseExpiresAt: number | null;
  lastError: string | null;
  createdAt: number;
  updatedAt: number;
  deliveredAt: number | null;
}

interface OutboxEnqueueInput<TPayload> {
  accountId: string;
  kind: string;
  idempotencyKey: string;
  orderingKey: string;
  payload: TPayload;
  assets?: ReadonlyArray<{ sourceUri: string; name: string }>;
}

type OutboxOutcome =
  | { status: 'delivered'; result?: unknown }
  | { status: 'retry'; error: string; retryAfterMs?: number }
  | { status: 'needs_reconcile'; error?: string }
  | { status: 'needs_attention'; error: string };

interface OutboxAttemptContext<TPayload> {
  readonly signal: AbortSignal;
  readonly now: number;
  /** Persist domain progress before the next side effect. */
  checkpoint(patch: Partial<TPayload>): Promise<void>;
}

interface OutboxPlugin<TPayload = unknown> {
  readonly kind: string;
  readonly payloadVersion: number;
  validate(raw: unknown): TPayload;
  execute(
    ctx: OutboxAttemptContext<TPayload>,
    operation: OutboxRecord<TPayload>,
  ): Promise<OutboxOutcome>;
  reconcile?(
    ctx: OutboxAttemptContext<TPayload>,
    operation: OutboxRecord<TPayload>,
  ): Promise<OutboxOutcome>;
  onDelivered?(
    operation: OutboxRecord<TPayload>,
    result: unknown,
  ): Promise<void>;
  onDiscard?(operation: OutboxRecord<TPayload>): Promise<void>;
}

interface OutboxContainer {
  register<TPayload>(plugin: OutboxPlugin<TPayload>): () => void;
  enqueue<TPayload>(input: OutboxEnqueueInput<TPayload>): Promise<OutboxRecord<TPayload>>;
  retry(operationId: string): Promise<void>;
  discard(operationId: string): Promise<void>;
  clearAccount(accountId: string): Promise<void>;
  resume(): Promise<void>;
  subscribe(listener: () => void): () => void;
  snapshot(accountId: string): readonly OutboxRecord[];
}
```

`enqueue` is idempotent on `(accountId, idempotencyKey)`: duplicate Watch transfers or double-taps return the existing operation instead of creating a second turn. `orderingKey` serializes work (for example `chat:<chatId>` and `new-chat`) while independent accounts/lanes can advance independently.

## Stored shape

```mermaid
erDiagram
  OUTBOX_OPERATIONS {
    text id PK
    text account_id
    text kind
    text idempotency_key
    text ordering_key
    integer payload_version
    text payload_json
    text state
    integer attempts
    integer next_attempt_at
    text lease_owner
    integer lease_expires_at
    text last_error
    integer created_at
    integer updated_at
    integer delivered_at
  }
  OUTBOX_ASSETS {
    text id PK
    text operation_id FK
    text owner_kind
    text ref
    integer created_at
  }
  OUTBOX_OPERATIONS ||--o{ OUTBOX_ASSETS : references
```

- `UNIQUE(account_id, idempotency_key)` is the retry/dedupe guarantee.
- A partial/covering due index on `(state, next_attempt_at, created_at)` drives the worker.
- A lane index on `(account_id, ordering_key, state)` prevents two operations in one conversation from sending at once.
- Payloads are versioned and validated by the plug-in on every load. Invalid/corrupt payloads move to `needs_attention` instead of being silently dropped.
- `delivered` is a short-lived tombstone kept for duplicate suppression and cleanup; it is pruned after a bounded TTL (for example 7 days). Assets are removed immediately after delivery.
- Asset rows reference either an outbox-managed file or an external handle such as a native Watch clip. Cleanup is idempotent and re-run for delivered/discarding rows on boot so a crash during cleanup cannot strand files or Watch clips.

## Operation lifecycle

```mermaid
stateDiagram-v2
  [*] --> queued: enqueue (asset staged, row committed)
  queued --> in_flight: worker claims lease
  in_flight --> delivered: server accepted + result recorded
  in_flight --> waiting_retry: definite failure / offline
  in_flight --> needs_reconcile: ambiguous transport result or app death
  in_flight --> needs_attention: permanent failure / invalid payload
  waiting_retry --> queued: next_attempt_at reached
  needs_reconcile --> delivered: reconcile confirms accepted
  needs_reconcile --> waiting_retry: reconcile confirms absent
  needs_reconcile --> needs_attention: reconcile cannot decide
  needs_attention --> queued: person taps retry
  queued --> discarding: person taps discard
  waiting_retry --> discarding: person taps discard
  needs_reconcile --> discarding: person taps discard
  needs_attention --> discarding: person taps discard
  delivered --> [*]: cleanup assets + prune tombstone
  discarding --> [*]: release assets + delete row
```

On boot, the container generates a new `runtimeId`. Any `in_flight` row owned by another runtime (or whose lease has expired) is moved to `needs_reconcile`; it is **not** blindly executed again. `needs_reconcile` requires the plug-in's `reconcile` result before delivery or retry.

## Happy path

```mermaid
sequenceDiagram
  autonumber
  actor Person
  participant Feature as Feature plug-in
  participant Outbox as Outbox container
  participant Store as SQLite + assets
  participant Worker as Worker
  participant Chat as Chat adapter
  participant Watch as Watch bridge

  Person->>Feature: stop phone recording / Watch clip received
  Feature->>Outbox: enqueue(kind, accountId, idempotencyKey, orderingKey, payload, assets)
  Outbox->>Store: stage asset, insert queued row
  Outbox-->>Feature: pending snapshot
  Outbox->>Worker: wake()
  Worker->>Store: claim row (lease, attempts + 1)
  alt transcript not yet checkpointed
    Worker->>Feature: execute: transcribe
    Feature->>Store: checkpoint transcript
  end
  Feature->>Chat: submit turn with stable generationId
  Chat-->>Feature: accepted {chatId, generationId}
  Feature-->>Worker: delivered + result
  Worker->>Store: mark delivered (tombstone)
  Worker->>Feature: onDelivered (idempotent)
  Feature->>Watch: completeRecording / endProcessing (Watch only)
  Worker->>Store: remove managed asset; schedule tombstone prune
  Outbox-->>Feature: delivered/removed snapshot
```

For phone voice, the recording is staged in the outbox asset directory **when recording stops**, before transcription. A transcription failure no longer deletes the only copy. For Watch, the native pending clip remains under `Omiro/PendingWatchRecordings` and the outbox holds an external reference until delivery is confirmed.

## Recovery and ambiguity

```mermaid
sequenceDiagram
  autonumber
  participant App as App start / foreground
  participant Outbox as Outbox container
  participant Store as SQLite
  participant Plugin as Feature plug-in
  participant Chat as Chat adapter

  App->>Outbox: resume()
  Outbox->>Store: recover in_flight rows from old runtime / expired leases
  Outbox->>Store: state = needs_reconcile
  Outbox->>Plugin: reconcile(op, stable idempotencyKey)
  Plugin->>Chat: look up existing generation / replay start with same generationId
  alt server already accepted (or run exists)
    Chat-->>Plugin: accepted / existing run
    Plugin-->>Outbox: delivered
    Outbox->>Store: tombstone + idempotent onDelivered cleanup
  else server definitely has no run (404 / absent)
    Chat-->>Plugin: not accepted
    Plugin-->>Outbox: retry (same idempotencyKey)
    Outbox->>Store: waiting_retry with backoff
  else still ambiguous / offline
    Chat-->>Plugin: network / unknown
    Plugin-->>Outbox: needs_reconcile
    Outbox->>Store: keep for next resume with backoff
  end
```

Rules for the chat plug-in:

- The stable `generationId` is the idempotency key. It is persisted before the first network call and reused for every retry.
- Existing chat target: look up the generation by `(chatId, generationId)`; if it exists, the user turn was accepted. Do not send a second user message.
- New chat target: retry `/start-stream` with the same `generationId`; the server replays the existing run and returns the created chat id instead of creating another chat.
- A request that may have reached the server returns `needs_reconcile`, never `retry` directly.
- Once delivered, the reply stream is independent of the outbox. The UI can adopt/resume the generation through the existing generation checkpoint/handoff path; the outbox does not wait for the assistant reply to finish before releasing the recording/clip.

## How features plug in

| Plug-in | Capture | Durable payload | Execute | Reconcile | Cleanup |
| --- | --- | --- | --- | --- | --- |
| `phone-voice-turn` | `useVoiceComposerInput` stops recording on the auto-send voice path; facade stages the file | `target`, `generationId`, `transcript?`, `endedAt` | Transcribe if `transcript` missing → checkpoint → submit chat turn | Same as chat adapter rules | Delete managed audio after delivery or discard; remove pending UI state |
| `watch-chat-turn` | `WatchBridgeProvider` receives/recover a clip; facade records external clip ref + resolved target | `turnId`, `taskIdentifier?`, `target`, `generationId`, `transcript?` | Transcript checkpoint (if needed) → submit chat turn | Same as chat adapter rules | `completeRecording` + `endProcessing` after delivery; discard ack after discard |

Target rules:

- An operation’s target is captured when queued (`chat:<id>` or `new-chat`), not re-read from the current screen when the worker retries. A Watch turn received while viewing chat A still goes to chat A even if the person later opens chat B.
- The `new-chat` lane is ordered so operations execute one at a time. Binding later queued turns in that lane to the first accepted chat id is a follow-up product decision; each operation currently keeps the target stored at capture time.
- Discard is explicit and person-visible for `needs_attention`/`needs_reconcile`; it removes the managed audio, releases the native Watch clip, and never sends a chat turn.

## UI projection

- A thin `useOutbox`/`useOutboxOperations` hook reads container snapshots with `useSyncExternalStore`, like the existing Watch transcript store.
- Chat surfaces show a pending/retrying turn row or composer status with retry/discard actions. Watch status maps queued/in-flight operations to the existing `thinking`/processing state and surfaces failures without inventing new navigation.
- `AuthProvider` passes the signed-in account id to the container and `clearLocalSessionState` calls `outbox.clearAccount(accountId)` (cancel in-flight work, discard/release assets, remove account rows) before the next account can use the device.
- iOS delivery is foreground-driven through `resume()` on app start, foreground, online, and enqueue. The container does not claim background execution guarantees; any background continuation is owned by the existing native background task mechanisms.

## Implementation seams

```text
apps/omiro/services/outbox/              isolated core + platform adapters
  core/                                  no feature or React Native imports
    container.ts                         facade, worker, recovery, subscriptions
    ports.ts                             OutboxStore, AssetStore, Plugin, Clock
    state-machine.ts                     transitions and invariants
  expo/
    sqlite-outbox-store.ts               expo-sqlite adapter, own DB + migrations
    file-outbox-assets.ts                expo-file-system adapter, atomic staging/removal
    outbox-provider.tsx                  composition root: register plugins + resume signals
  index.ts                               public facade/types

apps/omiro/services/chat/outbox/
  chat-turn-adapter.ts                   shared send/start/reconcile on chat client
  phone-voice-turn-plugin.ts
apps/omiro/services/watch/outbox/
  watch-chat-turn-plugin.ts
```

The composition root registers the two plug-ins; the core knows only the `OutboxPlugin` port. Tests can use an in-memory store and fake chat/bridge adapters to cover restart, duplicate delivery, lease recovery, ambiguity, retry, discard, account switching, and asset cleanup before device testing.

## Implementation status

Implemented in `apps/omiro`:

- Isolated container core: `services/outbox/core/` (`OutboxPlugin`, store/asset/logger ports, ordering lanes, leases, idempotent enqueue, checkpointing, backoff, recovery/reconcile, retry, discard, account cleanup, snapshots).
- Expo adapters: `services/outbox/expo/` (`omiro-outbox.db` SQLite schema, `Omiro/Outbox` file staging, runtime composition root, provider/hooks, account clear handler).
- Plug-ins: `services/chat/outbox/chat-turn-adapter.ts`, `services/voice/outbox/phone-voice-turn-plugin.ts`, `services/watch/outbox/watch-chat-turn-plugin.ts`.
- Capture wiring: phone auto-send voice recordings stage into the outbox when recording stops; Watch recordings stage an external clip reference and resolved target instead of transcribing in memory.
- UI projection: `components/outbox/PendingOutboxTurns.tsx` shows transcribing/sending/retrying/error state with Retry and Discard in chat and new-chat docks; Watch status derives thinking/error from outbox operations.
- Cleanup: sign-out/session reset clears the account through `clearOutboxAccount`; Watch discard acknowledges with `discardRecording` and removes the durable clip.
- Tests: container state machine/recovery/ordering, SQLite store round-trips, file asset staging/cleanup, plug-ins, chat adapter, Watch provider, and pending-turn UI.

Still to verify or follow up:

- Manual offline-to-online device journey proving one delivery and safe recording/clip removal, plus physical Watch round-trip.
- Orphan-asset maintenance wiring and the `new-chat` lane chat-id binding decision noted above.
