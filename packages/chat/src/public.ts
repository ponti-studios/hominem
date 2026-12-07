/**
 * `@hominem/chat` owns the chat contract and the reusable plumbing, and it is portable through
 * adapters.
 *
 * Server runtime: generation lifecycle, provider-chunk normalization, fragmented tool-call
 * reconstruction (chunks sharing a tool-call index and id), tool confirmation and idempotency,
 * durable event sequencing, persistence before publication, cancellation, retry and final context
 * accounting. Client runtime: the HTTP/SSE protocol, parsing, projections, deduplication, replay,
 * checkpoints, reconnection and observable generation state. Providers, domain tools, repositories,
 * publishers, Redis, auth and platform transports are injected at the edges. The core imports no
 * application service, database, React Query, Expo or provider. Apps keep product reactions (cache
 * invalidation, optimistic UI, haptics, navigation) and consume typed lifecycle events instead of
 * rebuilding protocol logic. Do not bring back a callback-shaped compatibility layer, the old
 * chat-sdk surface or root projection reducer exports, generation result aliases, duplicate RPC
 * contracts or persisted compatibility mappers. New shared chat behaviour goes here.
 *
 * Contract. Snapshots, attachments, tool-call records, lifecycle invariants, event schemas,
 * parsers, reducers and dedup live here, with one lifecycle fixture covering fragmented tool calls,
 * confirmation, failure, retry, commit and duplicate-event reduction. Confirmation state and
 * execution outcome are separate fields, and legacy overloaded `status` values are not accepted.
 *
 * Durable events. Each has a version, generation id, positive safe-integer sequence, discriminant
 * and validated JSON payload, and is the authority for replay. Projections, snapshots and client
 * cursors are derived. Text and reasoning deltas are live-only and carry no SSE id. An event is
 * appended before it is published or yielded, so a failed append can never look like a live
 * success. The first durable terminal decision (committed, failed or cancelled) wins races with
 * cancellation or failure. Confirmation is neither execution nor commitment; approval resumes the
 * same generation identity. A failure can be retried as a new attempt under that identity. Provider
 * usage is optional: a valid response commits without it and records `usageAvailable: false`
 * instead of inventing numbers. Tool effects run sequentially under durable idempotency keys, so
 * exactly-once depends on the tool honouring them. Cursors never prove an event exists, and live
 * deltas never advance them.
 *
 * Replay and recovery. A reconnect sends its latest durable cursor; the server subscribes before
 * loading history, buffers concurrent publications, replays in order, flushes and dedups by
 * generation and sequence. Recovery is owner-scoped and phase-specific: active checkpoints resume
 * or terminalize exactly once, awaiting-confirmation stays paused, and committed, cancelled and
 * failed runs replay history. Web and Omiro may use separate transports and storage but converge
 * on the same state.
 *
 * Application seam (services/api). Generation, replay, confirmation, cancellation, speech and
 * message-deletion cleanup are application operations independent of Hono. Routes authenticate,
 * validate transport input, invoke one operation and adapt the result; simple single-resource CRUD
 * may stay a direct repository adapter. The API route delegates SSE framing to the runtime and
 * writes context accounting once per committed provider response. Execution is still
 * request-bound; detached worker execution is separate work and must not be hidden in routes.
 *
 * Typed boundaries. Every external boundary (provider chunks, tool arguments, persisted events and
 * messages, SSE frames, replay cursors, failure callbacks) has one owner, a runtime parser and an
 * explicit malformed-input outcome: reject, safely terminalize, or close the transport. Errors and
 * telemetry carry only allowlisted correlation, category, validation path and structural metadata,
 * never provider content, chunks, tool arguments, results or credentials. New boundary behaviour
 * needs a runtime contract and a redaction test.
 */
export * from './chat.types';
export * from './generation-schemas';
export * from './sse';
export * from './capture-types';
export * from './dates';
export * from './generation-timing';
export { toolEventRoundTripFixture } from './generation-test-fixtures';
export * from './generation-events';
export type {
  ChatGenerationKind,
  GenerationActivePhase,
  GenerationDeltaEventPayload,
  GenerationEvent,
  GenerationEffectStore,
  GenerationHistoryEvent,
  GenerationHistoryEventPayload,
  GenerationHistoryEventType,
  GenerationInput,
  GenerationLifecycleState,
  GenerationPhase,
  GenerationState,
  GenerationStep,
  GenerationToolCall,
  ProviderChunk,
  ProviderToolCallDelta,
  ToolResult,
} from './generation-machine';
