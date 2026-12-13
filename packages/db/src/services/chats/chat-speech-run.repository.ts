import type { Selectable } from 'kysely';
import { sql } from 'kysely';

import type { DbHandle } from '../../transaction';
import type { AppChatSpeechRuns } from '../../types/database';

type ChatSpeechRunRow = Selectable<AppChatSpeechRuns>;

export type ChatSpeechRunStatus = 'pending' | 'succeeded' | 'failed';
export type ChatSpeechReconciliationStatus = 'pending' | 'succeeded' | 'failed';
// Whether anyone listened to the audio a run made. `not_tracked` is on-demand speech and runs from
// before this was recorded. `pending` is live audio still waiting for the phone's report, and
// `unreported` is a report that never came.
export type ChatSpeechHeardStatus =
  | 'not_tracked'
  | 'pending'
  | 'heard'
  | 'partial'
  | 'unheard'
  | 'unreported';

export interface ChatSpeechRunRecord {
  id: string;
  messageId: string;
  ownerUserId: string;
  usageEventId: string;
  provider: string;
  providerGenerationId: string | null;
  characterCount: number;
  status: ChatSpeechRunStatus;
  reconciliationStatus: ChatSpeechReconciliationStatus;
  reconciliationAttempts: number;
  lastReconciliationError: string | null;
  heardStatus: ChatSpeechHeardStatus;
  generatedClipCount: number | null;
  heardClipCount: number | null;
  unheardReason: string | null;
  audioStored: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ChatSpeechHeardInput {
  heardStatus: Exclude<ChatSpeechHeardStatus, 'not_tracked'>;
  generatedClipCount?: number | null;
  heardClipCount?: number | null;
  unheardReason?: string | null;
  audioStored?: boolean;
}

export interface CreateChatSpeechRunInput {
  id: string;
  messageId: string;
  ownerUserId: string;
  usageEventId: string;
  provider: string;
  characterCount: number;
  // Live audio that is still waiting to find out whether it was heard.
  heard?: ChatSpeechHeardInput;
}

export interface ChatSpeechUsageHealthRecord {
  pendingCount: number;
  failedCount: number;
  succeededCount: number;
  missingUsageEventCount: number;
  oldestPendingAt: string | null;
}

function parseSpeechRunStatus(value: string): ChatSpeechRunStatus {
  if (value === 'pending' || value === 'succeeded' || value === 'failed') return value;
  throw new Error('Invalid chat speech run status');
}

function parseReconciliationStatus(value: string): ChatSpeechReconciliationStatus {
  if (value === 'pending' || value === 'succeeded' || value === 'failed') return value;
  throw new Error('Invalid chat speech reconciliation status');
}

function parseHeardStatus(value: string): ChatSpeechHeardStatus {
  if (
    value === 'not_tracked' ||
    value === 'pending' ||
    value === 'heard' ||
    value === 'partial' ||
    value === 'unheard' ||
    value === 'unreported'
  ) {
    return value;
  }
  throw new Error('Invalid chat speech heard status');
}

function heardValues(heard: ChatSpeechHeardInput | undefined) {
  return heard
    ? {
        heardStatus: heard.heardStatus,
        generatedClipCount: heard.generatedClipCount ?? null,
        heardClipCount: heard.heardClipCount ?? null,
        unheardReason: heard.unheardReason ?? null,
        audioStored: heard.audioStored ?? false,
      }
    : {};
}

function toRecord(row: ChatSpeechRunRow): ChatSpeechRunRecord {
  return {
    id: row.id,
    messageId: row.messageId,
    ownerUserId: row.ownerUserId,
    usageEventId: row.usageEventId,
    provider: row.provider,
    providerGenerationId: row.providerGenerationId,
    characterCount: row.characterCount,
    status: parseSpeechRunStatus(row.status),
    reconciliationStatus: parseReconciliationStatus(row.reconciliationStatus),
    reconciliationAttempts: row.reconciliationAttempts,
    lastReconciliationError: row.lastReconciliationError,
    heardStatus: parseHeardStatus(row.heardStatus),
    generatedClipCount: row.generatedClipCount,
    heardClipCount: row.heardClipCount,
    unheardReason: row.unheardReason,
    audioStored: row.audioStored,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

export const ChatSpeechRunRepository = {
  async create(handle: DbHandle, input: CreateChatSpeechRunInput): Promise<ChatSpeechRunRecord> {
    const row = await handle
      .insertInto('app.chatSpeechRuns')
      .values({
        id: input.id,
        messageId: input.messageId,
        ownerUserId: input.ownerUserId,
        usageEventId: input.usageEventId,
        provider: input.provider,
        characterCount: input.characterCount,
        ...heardValues(input.heard),
      })
      .returningAll()
      .executeTakeFirstOrThrow();

    return toRecord(row);
  },

  async createIfAbsent(
    handle: DbHandle,
    input: CreateChatSpeechRunInput,
  ): Promise<ChatSpeechRunRecord> {
    const inserted = await handle
      .insertInto('app.chatSpeechRuns')
      .values({
        id: input.id,
        messageId: input.messageId,
        ownerUserId: input.ownerUserId,
        usageEventId: input.usageEventId,
        provider: input.provider,
        characterCount: input.characterCount,
        ...heardValues(input.heard),
      })
      .onConflict((conflict) => conflict.column('id').doNothing())
      .returningAll()
      .executeTakeFirst();
    if (inserted) return toRecord(inserted);

    const existing = await handle
      .selectFrom('app.chatSpeechRuns')
      .selectAll()
      .where('id', '=', input.id)
      .executeTakeFirst();
    if (!existing) throw new Error('Chat speech run idempotency record disappeared');
    if (
      existing.messageId !== input.messageId ||
      existing.ownerUserId !== input.ownerUserId ||
      existing.usageEventId !== input.usageEventId ||
      existing.provider !== input.provider ||
      existing.characterCount !== input.characterCount
    ) {
      throw new Error('Chat speech run idempotency key was reused with different input');
    }
    return toRecord(existing);
  },

  async getById(
    handle: DbHandle,
    id: string,
    ownerUserId?: string,
  ): Promise<ChatSpeechRunRecord | null> {
    let query = handle.selectFrom('app.chatSpeechRuns').selectAll().where('id', '=', id);
    if (ownerUserId) {
      query = query.where('ownerUserId', '=', ownerUserId);
    }
    const row = await query.executeTakeFirst();
    return row ? toRecord(row) : null;
  },

  // The newest run for a message, which is the one a heard report is about.
  async getLatestByMessageId(
    handle: DbHandle,
    messageId: string,
    ownerUserId: string,
  ): Promise<ChatSpeechRunRecord | null> {
    const row = await handle
      .selectFrom('app.chatSpeechRuns')
      .selectAll()
      .where('messageId', '=', messageId)
      .where('ownerUserId', '=', ownerUserId)
      .orderBy('createdAt', 'desc')
      .limit(1)
      .executeTakeFirst();
    return row ? toRecord(row) : null;
  },

  // Records what the phone reported. Only a run still `pending` can change, so a report that
  // arrives twice, or after the sweep gave up on it, does not rewrite the record.
  async recordHeard(
    handle: DbHandle,
    input: { id: string } & ChatSpeechHeardInput,
  ): Promise<ChatSpeechRunRecord | null> {
    const row = await handle
      .updateTable('app.chatSpeechRuns')
      .set(heardValues(input))
      .where('id', '=', input.id)
      .where('heardStatus', '=', 'pending')
      .returningAll()
      .executeTakeFirst();
    return row ? toRecord(row) : null;
  },

  async setProviderGenerationId(
    handle: DbHandle,
    input: { id: string; providerGenerationId: string },
  ): Promise<ChatSpeechRunRecord | null> {
    const row = await handle
      .updateTable('app.chatSpeechRuns')
      .set({ providerGenerationId: input.providerGenerationId })
      .where('id', '=', input.id)
      .returningAll()
      .executeTakeFirst();
    return row ? toRecord(row) : null;
  },

  async markComplete(
    handle: DbHandle,
    input: { id: string; status: Exclude<ChatSpeechRunStatus, 'pending'> },
  ): Promise<ChatSpeechRunRecord | null> {
    const row = await handle
      .updateTable('app.chatSpeechRuns')
      .set({ status: input.status })
      .where('id', '=', input.id)
      .returningAll()
      .executeTakeFirst();
    return row ? toRecord(row) : null;
  },

  async markReconciliation(
    handle: DbHandle,
    input: {
      id: string;
      status: ChatSpeechReconciliationStatus;
      error?: string | null;
    },
  ): Promise<ChatSpeechRunRecord | null> {
    const row = await handle
      .updateTable('app.chatSpeechRuns')
      .set((eb) => ({
        reconciliationStatus: input.status,
        reconciliationAttempts: eb('reconciliationAttempts', '+', 1),
        lastReconciliationError: input.error ?? null,
      }))
      .where('id', '=', input.id)
      .returningAll()
      .executeTakeFirst();
    return row ? toRecord(row) : null;
  },

  async markInitialReconciliation(
    handle: DbHandle,
    input: {
      id: string;
      status: ChatSpeechReconciliationStatus;
      error?: string | null;
    },
  ): Promise<ChatSpeechRunRecord | null> {
    const row = await handle
      .updateTable('app.chatSpeechRuns')
      .set({
        reconciliationStatus: input.status,
        lastReconciliationError: input.error ?? null,
      })
      .where('id', '=', input.id)
      .where('reconciliationStatus', '=', 'pending')
      .where('reconciliationAttempts', '=', 0)
      .returningAll()
      .executeTakeFirst();
    return row ? toRecord(row) : null;
  },

  async listPending(handle: DbHandle, limit = 100): Promise<ChatSpeechRunRecord[]> {
    const rows = await handle
      .selectFrom('app.chatSpeechRuns')
      .selectAll()
      .where('reconciliationStatus', '=', 'pending')
      .where('providerGenerationId', 'is not', null)
      .orderBy('createdAt', 'asc')
      .limit(limit)
      .execute();
    return rows.map((row) => toRecord(row));
  },

  async getUsageHealth(handle: DbHandle): Promise<ChatSpeechUsageHealthRecord> {
    const row = await handle
      .selectFrom('app.chatSpeechRuns as runs')
      .select([
        sql<number>`count(*) FILTER (WHERE runs.reconciliation_status = 'pending')`.as(
          'pendingCount',
        ),
        sql<number>`count(*) FILTER (WHERE runs.reconciliation_status = 'failed')`.as(
          'failedCount',
        ),
        sql<number>`count(*) FILTER (WHERE runs.reconciliation_status = 'succeeded')`.as(
          'succeededCount',
        ),
        sql<number>`count(*) FILTER (
          WHERE runs.provider_generation_id IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM app.ai_usage_events AS events
            WHERE events.id = runs.usage_event_id
          )
        )`.as('missingUsageEventCount'),
        sql<Date | string | null>`min(runs.created_at) FILTER (
          WHERE runs.reconciliation_status = 'pending'
        )`.as('oldestPendingAt'),
      ])
      .executeTakeFirstOrThrow();

    return {
      pendingCount: Number(row.pendingCount ?? 0),
      failedCount: Number(row.failedCount ?? 0),
      succeededCount: Number(row.succeededCount ?? 0),
      missingUsageEventCount: Number(row.missingUsageEventCount ?? 0),
      oldestPendingAt:
        row.oldestPendingAt == null ? null : new Date(row.oldestPendingAt).toISOString(),
    };
  },
};
