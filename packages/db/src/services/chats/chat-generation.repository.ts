import {
  type GenerationPhase,
  type GenerationHistoryEventPayload,
  type ToolResult,
} from '@hominem/chat';
import {
  rebuildGenerationProjection,
  reduceGenerationProjection,
  type GenerationRunIdentity,
  type GenerationRunProjection,
} from '@hominem/chat/projection';
import { GenerationHistoryEventPayloadSchema } from '@hominem/chat/schemas';
import { isObject } from '@hominem/utils';
import type { Selectable } from 'kysely';

import { ValidationError } from '../../errors';
import type { DbHandle } from '../../transaction';
import type {
  AppChatGenerationEvents,
  AppChatGenerationToolEffects,
  Json,
} from '../../types/database';
type GenerationEventRow = Selectable<AppChatGenerationEvents>;
type ToolEffectRow = Selectable<AppChatGenerationToolEffects>;
type GenerationRunRow = {
  id: string;
  chatId: string;
  ownerUserId: string;
  kind: string;
  userMessageId: string | null;
  targetAssistantMessageId: string | null;
};

type GenerationRunProjectionRow = GenerationRunRow & {
  status: string;
  assistantMessageId: string | null;
  errorMessage: string | null;
};

const GENERATION_STATUSES: readonly GenerationPhase[] = [
  'preparing',
  'running',
  'cancel_requested',
  'awaiting_confirmation',
  'saving',
  'committed',
  'cancelled',
  'failed',
];

type JsonObject = Record<string, unknown>;

function isJsonObject(value: unknown): value is JsonObject {
  return isObject(value);
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isToolResult(value: unknown): value is ToolResult {
  if (!value || !isJsonObject(value)) return false;
  return (
    isString(value.callId) &&
    isString(value.toolName) &&
    isString(value.content) &&
    typeof value.error === 'boolean'
  );
}

function invalidGenerationData(field: string, details?: Record<string, unknown>): ValidationError {
  return new ValidationError(`Invalid chat generation ${field}`, details);
}

export function parseGenerationEventPayload(value: unknown): GenerationHistoryEventPayload {
  const result = GenerationHistoryEventPayloadSchema.safeParse(value);
  if (!result.success) {
    throw invalidGenerationData('event payload');
  }
  return result.data;
}

export function parseToolResult(value: unknown): ToolResult {
  if (!isToolResult(value)) throw invalidGenerationData('tool result');
  return value;
}

export function parseGenerationKind(value: string): GenerationRunIdentity['kind'] {
  if (value === 'send' || value === 'start' || value === 'regenerate') return value;
  throw invalidGenerationData('kind');
}

export function parseGenerationStatus(value: string): GenerationPhase {
  const status = GENERATION_STATUSES.find((candidate) => candidate === value);
  if (status) return status;
  throw invalidGenerationData('status');
}

export function toJsonValue(value: unknown): Json {
  if (value === null) return null;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (Array.isArray(value)) return value.map(toJsonValue);
  if (isObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, toJsonValue(entry)]),
    );
  }
  throw new Error('Value is not JSON serializable');
}

export interface ChatGenerationEventRecord {
  id: string;
  generationId: string;
  sequence: number;
  type: GenerationHistoryEventPayload['type'];
  payload: GenerationHistoryEventPayload;
  idempotencyKey: string | null;
  createdAt: string;
}

export interface AppendChatGenerationEventInput {
  generationId: string;
  ownerUserId: string;
  event: GenerationHistoryEventPayload;
  idempotencyKey?: string;
}

export interface AppendChatGenerationEventsInput {
  generationId: string;
  ownerUserId: string;
  events: ReadonlyArray<{ event: GenerationHistoryEventPayload; idempotencyKey?: string }>;
}

export interface ChatGenerationToolEffectRecord {
  id: string;
  generationId: string;
  idempotencyKey: string;
  toolName: string;
  result: ToolResult;
  createdAt: string;
}

function toEventRecord(row: GenerationEventRow): ChatGenerationEventRecord {
  const sequence = Number(row.sequence);
  if (!Number.isSafeInteger(sequence) || sequence < 1) {
    throw new ValidationError('Chat generation event sequence is outside the safe integer range', {
      generationId: row.generationId,
      field: 'sequence',
    });
  }
  const payload = parseGenerationEventPayload(row.payload);
  return {
    id: row.id,
    generationId: row.generationId,
    sequence,
    type: payload.type,
    payload,
    idempotencyKey: row.idempotencyKey,
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

function toGenerationIdentity(row: GenerationRunRow): GenerationRunIdentity {
  return {
    generationId: row.id,
    chatId: row.chatId,
    ownerUserId: row.ownerUserId,
    kind: parseGenerationKind(row.kind),
    userMessageId: row.userMessageId,
    targetAssistantMessageId: row.targetAssistantMessageId,
  };
}

function toCurrentProjection(row: GenerationRunProjectionRow): GenerationRunProjection | null {
  if (row.status === 'preparing') return null;
  return {
    ...toGenerationIdentity(row),
    status: parseGenerationStatus(row.status),
    assistantMessageId: row.assistantMessageId,
    errorMessage: row.errorMessage,
  };
}

function projectionUpdate(projection: GenerationRunProjection) {
  return {
    status: projection.status,
    assistantMessageId: projection.assistantMessageId,
    errorMessage: projection.errorMessage,
  };
}

function assertSafeCursor(afterSequence: number): void {
  if (!Number.isSafeInteger(afterSequence) || afterSequence < 0) {
    throw new Error('Chat generation event cursor is outside the safe integer range');
  }
}

function toToolEffectRecord(row: ToolEffectRow): ChatGenerationToolEffectRecord {
  return {
    id: row.id,
    generationId: row.generationId,
    idempotencyKey: row.idempotencyKey,
    toolName: row.toolName,
    result: parseToolResult(row.result),
    createdAt: new Date(row.createdAt).toISOString(),
  };
}

export const CHAT_GENERATION_EVENTS_CHANNEL = 'chat_generation_events';

namespace ChatGenerationEvents {
  export function getByIdempotencyKey(
    handle: DbHandle,
    generationId: string,
    idempotencyKey: string,
  ): Promise<GenerationEventRow | undefined> {
    return handle
      .selectFrom('app.chatGenerationEvents')
      .selectAll()
      .where('generationId', '=', generationId)
      .where('idempotencyKey', '=', idempotencyKey)
      .executeTakeFirst();
  }
}

async function appendEventsCore(
  handle: DbHandle,
  input: AppendChatGenerationEventsInput,
): Promise<ChatGenerationEventRecord[]> {
  if (input.events.length === 0) return [];

  const run = await handle
    .selectFrom('app.chatGenerationRuns')
    .select([
      'id',
      'chatId',
      'ownerUserId',
      'kind',
      'userMessageId',
      'targetAssistantMessageId',
      'status',
      'assistantMessageId',
      'errorMessage',
    ])
    .where('id', '=', input.generationId)
    .where('ownerUserId', '=', input.ownerUserId)
    .forUpdate()
    .executeTakeFirstOrThrow();

  const firstKey = input.events[0]?.idempotencyKey;
  if (firstKey) {
    const existingFirst = await ChatGenerationEvents.getByIdempotencyKey(
      handle,
      input.generationId,
      firstKey,
    );
    if (existingFirst) {
      return Promise.all(
        input.events.map(async ({ idempotencyKey }) => {
          if (idempotencyKey === firstKey) return toEventRecord(existingFirst);
          if (!idempotencyKey) {
            throw invalidGenerationData('event batch', {
              reason:
                'batch was already appended but this event has no idempotencyKey to look it up by',
            });
          }
          const record = await ChatGenerationEvents.getByIdempotencyKey(
            handle,
            input.generationId,
            idempotencyKey,
          );
          if (!record) {
            throw invalidGenerationData('event batch', {
              reason: 'batch was partially appended by a prior attempt',
              idempotencyKey,
            });
          }
          return toEventRecord(record);
        }),
      );
    }
  }

  const identity = toGenerationIdentity(run);
  let current = toCurrentProjection(run);
  const values = input.events.map(({ event, idempotencyKey }) => {
    current = reduceGenerationProjection(current, identity, event);
    return {
      generationId: input.generationId,
      type: event.type,
      payload: toJsonValue(event),
      idempotencyKey: idempotencyKey ?? null,
    };
  });

  const inserted = await handle
    .insertInto('app.chatGenerationEvents')
    .values(values)
    .returningAll()
    .execute();

  const next = current;
  if (!next) throw new Error('Chat generation event batch produced no projection');
  await handle
    .updateTable('app.chatGenerationRuns')
    .set({
      ...projectionUpdate(next),
      encryptedSnapshot: ['committed', 'cancelled', 'failed'].includes(next.status)
        ? null
        : undefined,
    })
    .where('id', '=', input.generationId)
    .where('ownerUserId', '=', input.ownerUserId)
    .executeTakeFirstOrThrow();

  return inserted.map(toEventRecord);
}

export const ChatGenerationRepository = {
  async deleteRun(
    handle: DbHandle,
    input: { generationId: string; ownerUserId: string },
  ): Promise<void> {
    await handle
      .deleteFrom('app.chatGenerationRuns')
      .where('id', '=', input.generationId)
      .where('ownerUserId', '=', input.ownerUserId)
      .execute();
  },

  async deleteByMessageIds(
    handle: DbHandle,
    input: { chatId: string; messageIds: string[] },
  ): Promise<void> {
    if (input.messageIds.length === 0) return;
    await handle
      .deleteFrom('app.chatGenerationRuns')
      .where('chatId', '=', input.chatId)
      .where((eb) =>
        eb.or([
          eb('userMessageId', 'in', input.messageIds),
          eb('targetAssistantMessageId', 'in', input.messageIds),
          eb('assistantMessageId', 'in', input.messageIds),
        ]),
      )
      .execute();
  },

  async appendEvent(
    handle: DbHandle,
    input: AppendChatGenerationEventInput,
  ): Promise<ChatGenerationEventRecord> {
    const [record] = await appendEventsCore(handle, {
      generationId: input.generationId,
      ownerUserId: input.ownerUserId,
      events: [{ event: input.event, idempotencyKey: input.idempotencyKey }],
    });
    if (!record) throw new Error('Chat generation event was not appended');
    return record;
  },

  appendEvents(
    handle: DbHandle,
    input: AppendChatGenerationEventsInput,
  ): Promise<ChatGenerationEventRecord[]> {
    return appendEventsCore(handle, input);
  },

  async listEvents(
    handle: DbHandle,
    generationId: string,
    ownerUserId: string,
    afterSequence = 0,
  ): Promise<ChatGenerationEventRecord[]> {
    assertSafeCursor(afterSequence);
    const rows = await handle
      .selectFrom('app.chatGenerationEvents as event')
      .innerJoin('app.chatGenerationRuns as run', 'run.id', 'event.generationId')
      .select([
        'event.id',
        'event.generationId',
        'event.sequence',
        'event.type',
        'event.payload',
        'event.idempotencyKey',
        'event.createdAt',
        'event.updatedAt',
      ])
      .where('event.generationId', '=', generationId)
      .where('run.ownerUserId', '=', ownerUserId)
      .where('event.sequence', '>', String(afterSequence))
      .orderBy('event.sequence', 'asc')
      .execute();

    return rows.map(toEventRecord);
  },

  /** The tool activity behind each of these assistant messages, oldest first. */
  async listToolEventsByAssistantMessage(
    handle: DbHandle,
    input: { chatId: string; ownerUserId: string; assistantMessageIds: readonly string[] },
  ): Promise<Map<string, GenerationHistoryEventPayload[]>> {
    const eventsByMessage = new Map<string, GenerationHistoryEventPayload[]>();
    if (input.assistantMessageIds.length === 0) return eventsByMessage;
    const rows = await handle
      .selectFrom('app.chatGenerationEvents as event')
      .innerJoin('app.chatGenerationRuns as run', 'run.id', 'event.generationId')
      .select(['run.assistantMessageId', 'event.payload'])
      .where('run.chatId', '=', input.chatId)
      .where('run.ownerUserId', '=', input.ownerUserId)
      .where('run.assistantMessageId', 'in', input.assistantMessageIds)
      .where('event.type', 'in', [
        'tool.requested',
        'tool.completed',
        'tool.failed',
        'confirmation.required',
      ])
      .orderBy('event.sequence', 'asc')
      .execute();
    for (const row of rows) {
      if (!row.assistantMessageId) continue;
      const events = eventsByMessage.get(row.assistantMessageId) ?? [];
      events.push(parseGenerationEventPayload(row.payload));
      eventsByMessage.set(row.assistantMessageId, events);
    }
    return eventsByMessage;
  },

  async getEventBySequence(
    handle: DbHandle,
    generationId: string,
    sequence: number,
  ): Promise<ChatGenerationEventRecord | null> {
    const row = await handle
      .selectFrom('app.chatGenerationEvents')
      .selectAll()
      .where('generationId', '=', generationId)
      .where('sequence', '=', String(sequence))
      .executeTakeFirst();
    return row ? toEventRecord(row) : null;
  },

  async saveSnapshot(
    handle: DbHandle,
    generationId: string,
    ownerUserId: string,
    encryptedSnapshot: string,
  ): Promise<void> {
    await handle
      .updateTable('app.chatGenerationRuns')
      .set({ encryptedSnapshot })
      .where('id', '=', generationId)
      .where('ownerUserId', '=', ownerUserId)
      .where('status', 'not in', ['committed', 'cancelled', 'failed'])
      .returning('id')
      .executeTakeFirstOrThrow();
  },

  async forceFail(
    handle: DbHandle,
    input: { generationId: string; ownerUserId: string; errorMessage: string },
  ): Promise<void> {
    await handle
      .updateTable('app.chatGenerationRuns')
      .set({ status: 'failed', errorMessage: input.errorMessage })
      .where('id', '=', input.generationId)
      .where('ownerUserId', '=', input.ownerUserId)
      .where('status', 'not in', ['committed', 'cancelled', 'failed'])
      .executeTakeFirst();
  },

  async getSnapshot(
    handle: DbHandle,
    generationId: string,
    ownerUserId: string,
  ): Promise<string | null> {
    const row = await handle
      .selectFrom('app.chatGenerationRuns')
      .select('encryptedSnapshot')
      .where('id', '=', generationId)
      .where('ownerUserId', '=', ownerUserId)
      .where('status', 'not in', ['committed', 'cancelled', 'failed'])
      .executeTakeFirst();

    return row?.encryptedSnapshot ?? null;
  },

  async rebuildProjection(
    handle: DbHandle,
    generationId: string,
    ownerUserId: string,
  ): Promise<GenerationRunProjection> {
    const run = await handle
      .selectFrom('app.chatGenerationRuns')
      .select(['id', 'chatId', 'ownerUserId', 'kind', 'userMessageId', 'targetAssistantMessageId'])
      .where('id', '=', generationId)
      .where('ownerUserId', '=', ownerUserId)
      .forUpdate()
      .executeTakeFirstOrThrow();
    const rows = await handle
      .selectFrom('app.chatGenerationEvents')
      .selectAll()
      .where('generationId', '=', generationId)
      .orderBy('sequence', 'asc')
      .execute();
    const identity = toGenerationIdentity(run);
    const projection = rebuildGenerationProjection(
      identity,
      rows.map((row) => parseGenerationEventPayload(row.payload)),
    );
    await handle
      .updateTable('app.chatGenerationRuns')
      .set({
        ...projectionUpdate(projection),
        encryptedSnapshot: ['committed', 'cancelled', 'failed'].includes(projection.status)
          ? null
          : undefined,
      })
      .where('id', '=', generationId)
      .where('ownerUserId', '=', ownerUserId)
      .executeTakeFirstOrThrow();
    return projection;
  },

  async getToolEffect(
    handle: DbHandle,
    input: { generationId: string; ownerUserId: string; idempotencyKey: string },
  ): Promise<ChatGenerationToolEffectRecord | null> {
    const row = await handle
      .selectFrom('app.chatGenerationToolEffects as effect')
      .innerJoin('app.chatGenerationRuns as run', 'run.id', 'effect.generationId')
      .select([
        'effect.id',
        'effect.generationId',
        'effect.idempotencyKey',
        'effect.toolName',
        'effect.result',
        'effect.createdAt',
      ])
      .where('effect.generationId', '=', input.generationId)
      .where('run.ownerUserId', '=', input.ownerUserId)
      .where('effect.idempotencyKey', '=', input.idempotencyKey)
      .executeTakeFirst();

    return row ? toToolEffectRecord(row) : null;
  },

  async listToolEffects(
    handle: DbHandle,
    input: { generationId: string; ownerUserId: string },
  ): Promise<ChatGenerationToolEffectRecord[]> {
    const rows = await handle
      .selectFrom('app.chatGenerationToolEffects as effect')
      .innerJoin('app.chatGenerationRuns as run', 'run.id', 'effect.generationId')
      .select([
        'effect.id',
        'effect.generationId',
        'effect.idempotencyKey',
        'effect.toolName',
        'effect.result',
        'effect.createdAt',
      ])
      .where('effect.generationId', '=', input.generationId)
      .where('run.ownerUserId', '=', input.ownerUserId)
      .orderBy('effect.createdAt', 'asc')
      .orderBy('effect.id', 'asc')
      .execute();

    return rows.map(toToolEffectRecord);
  },

  async saveToolEffect(
    handle: DbHandle,
    input: {
      generationId: string;
      ownerUserId: string;
      idempotencyKey: string;
      toolName: string;
      result: ToolResult;
    },
  ): Promise<ChatGenerationToolEffectRecord> {
    await handle
      .selectFrom('app.chatGenerationRuns')
      .select('id')
      .where('id', '=', input.generationId)
      .where('ownerUserId', '=', input.ownerUserId)
      .forUpdate()
      .executeTakeFirstOrThrow();

    await handle
      .insertInto('app.chatGenerationToolEffects')
      .values({
        generationId: input.generationId,
        idempotencyKey: input.idempotencyKey,
        toolName: input.toolName,
        result: toJsonValue(input.result),
      })
      .onConflict((conflict) => conflict.columns(['generationId', 'idempotencyKey']).doNothing())
      .execute();

    const saved = await ChatGenerationRepository.getToolEffect(handle, input);
    if (!saved) throw new Error('Unable to persist chat generation tool effect');
    return saved;
  },
};
