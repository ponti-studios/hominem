import type { Selectable } from 'kysely';

import type { DbHandle } from '../../transaction';
import type { AppCaptureProposals, Json } from '../../types/database';

type CaptureProposalRow = Selectable<AppCaptureProposals>;

export type CaptureProposalStatus = 'draft' | 'saved';

export interface CaptureProposalRecord {
  id: string;
  ownerUserId: string;
  proposal: Json;
  status: CaptureProposalStatus;
  result: Json | null;
  createdAt: string;
  savedAt: string | null;
}

function toCaptureProposalRecord(row: CaptureProposalRow): CaptureProposalRecord {
  const status: CaptureProposalStatus = row.status === 'saved' ? 'saved' : 'draft';
  return {
    id: row.id,
    ownerUserId: row.ownerUserid,
    proposal: row.proposal,
    status,
    result: row.result ?? null,
    createdAt: new Date(row.createdat).toISOString(),
    savedAt: row.savedat ? new Date(row.savedat).toISOString() : null,
  };
}

export const CaptureProposalRepository = {
  async create(
    handle: DbHandle,
    input: { ownerId: string; proposal: Json },
  ): Promise<CaptureProposalRecord> {
    const row = await handle
      .insertInto('app.captureProposals')
      .values({
        ownerUserid: input.ownerId,
        proposal: input.proposal,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    return toCaptureProposalRecord(row);
  },

  async getOwned(
    handle: DbHandle,
    input: { id: string; userId: string },
  ): Promise<CaptureProposalRecord | null> {
    const row = await handle
      .selectFrom('app.captureProposals')
      .selectAll()
      .where('id', '=', input.id)
      .where('ownerUserid', '=', input.userId)
      .executeTakeFirst();
    return row ? toCaptureProposalRecord(row) : null;
  },

  async markSaved(
    handle: DbHandle,
    input: { id: string; userId: string; result: Json },
  ): Promise<CaptureProposalRecord | null> {
    const row = await handle
      .updateTable('app.captureProposals')
      .set({
        status: 'saved',
        result: input.result,
        savedat: new Date(),
      })
      .where('id', '=', input.id)
      .where('ownerUserid', '=', input.userId)
      .returningAll()
      .executeTakeFirst();
    return row ? toCaptureProposalRecord(row) : null;
  },
};
