import { sql, type Selectable } from 'kysely';

import type { DbHandle } from '../../transaction';
import { runInTransaction } from '../../transaction';
import type { AppBillingMemberships, AppBillingSubscriptions } from '../../types/database';

type BillingSubscriptionRow = Selectable<AppBillingSubscriptions>;
type BillingMembershipRow = Selectable<AppBillingMemberships>;

export const FOUNDING_SEATS = 100;

export type BillingTier = 'core' | 'ai' | 'rhodium' | 'iridium';
export type BillingStatus =
  | 'active'
  | 'trialing'
  | 'past_due'
  | 'unpaid'
  | 'canceled'
  | 'incomplete'
  | 'incomplete_expired'
  | 'paused';
export type BillingUsageKind = 'chat' | 'skill';

export interface BillingMembershipRecord {
  userId: string;
  tier: 'osmium';
  grantedByUserId: string | null;
  grantedAt: string;
}

export interface BillingSubscriptionRecord {
  userId: string;
  tier: BillingTier;
  status: BillingStatus;
  stripeCustomerId: string;
  stripeSubscriptionId: string;
  pricePence: number;
  founding: boolean;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SaveBillingSubscriptionInput {
  userId: string;
  tier: BillingTier;
  status: BillingStatus;
  stripeCustomerId: string;
  stripeSubscriptionId: string;
  pricePence: number;
  founding: boolean;
  currentPeriodEnd: Date;
  cancelAtPeriodEnd: boolean;
}

const TIERS: readonly BillingTier[] = ['core', 'ai', 'rhodium', 'iridium'];
const STATUSES: readonly BillingStatus[] = [
  'active',
  'trialing',
  'past_due',
  'unpaid',
  'canceled',
  'incomplete',
  'incomplete_expired',
  'paused',
];
const USAGE_KINDS: readonly BillingUsageKind[] = ['chat', 'skill'];

function parseTier(value: string): BillingTier {
  const tier = TIERS.find((candidate) => candidate === value);
  if (!tier) throw new Error(`Invalid billing tier: ${value}`);
  return tier;
}

function parseStatus(value: string): BillingStatus {
  const status = STATUSES.find((candidate) => candidate === value);
  if (!status) throw new Error(`Invalid billing status: ${value}`);
  return status;
}

function parseUsageKind(value: string): BillingUsageKind {
  const kind = USAGE_KINDS.find((candidate) => candidate === value);
  if (!kind) throw new Error(`Invalid billing usage kind: ${value}`);
  return kind;
}

function toRecord(row: BillingSubscriptionRow): BillingSubscriptionRecord {
  return {
    userId: row.userId,
    tier: parseTier(row.tier),
    status: parseStatus(row.status),
    stripeCustomerId: row.stripeCustomerId,
    stripeSubscriptionId: row.stripeSubscriptionId,
    pricePence: row.pricePence,
    founding: row.founding,
    currentPeriodEnd: new Date(row.currentPeriodEnd).toISOString(),
    cancelAtPeriodEnd: row.cancelAtPeriodEnd,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
  };
}

function toMembershipRecord(row: BillingMembershipRow): BillingMembershipRecord {
  return {
    userId: row.userId,
    tier: 'osmium',
    grantedByUserId: row.grantedByUserId,
    grantedAt: new Date(row.grantedAt).toISOString(),
  };
}

export async function getOsmiumMembership(
  db: DbHandle,
  userId: string,
): Promise<BillingMembershipRecord | null> {
  const row = await db
    .selectFrom('app.billingMemberships')
    .selectAll()
    .where('userId', '=', userId)
    .where('revokedAt', 'is', null)
    .executeTakeFirst();
  return row ? toMembershipRecord(row) : null;
}

export async function grantOsmiumMembership(
  db: DbHandle,
  input: { userId: string; grantedByUserId: string },
): Promise<BillingMembershipRecord> {
  const now = new Date();
  const row = await db
    .insertInto('app.billingMemberships')
    .values({
      userId: input.userId,
      tier: 'osmium',
      grantedByUserId: input.grantedByUserId,
      grantedAt: now,
      revokedByUserId: null,
      revokedAt: null,
    })
    .onConflict((oc) =>
      oc.column('userId').doUpdateSet({
        tier: 'osmium',
        grantedByUserId: input.grantedByUserId,
        grantedAt: now,
        revokedByUserId: null,
        revokedAt: null,
        updatedAt: now,
      }),
    )
    .returningAll()
    .executeTakeFirstOrThrow();
  return toMembershipRecord(row);
}

export async function revokeOsmiumMembership(
  db: DbHandle,
  input: { userId: string; revokedByUserId: string },
): Promise<boolean> {
  const result = await db
    .updateTable('app.billingMemberships')
    .set({ revokedByUserId: input.revokedByUserId, revokedAt: new Date(), updatedAt: new Date() })
    .where('userId', '=', input.userId)
    .where('revokedAt', 'is', null)
    .executeTakeFirst();
  return Number(result.numUpdatedRows) > 0;
}

export async function save(
  input: SaveBillingSubscriptionInput,
): Promise<BillingSubscriptionRecord> {
  return runInTransaction(async (trx) => {
    if (input.founding) {
      await sql`SELECT pg_advisory_xact_lock(hashtext('app.billing_subscriptions.founding'))`.execute(
        trx,
      );
    }

    const existing = await trx
      .selectFrom('app.billingSubscriptions')
      .select(['founding', 'stripeSubscriptionId'])
      .where('userId', '=', input.userId)
      .executeTakeFirst();
    const keepsSeat =
      existing?.founding === true && existing.stripeSubscriptionId === input.stripeSubscriptionId;
    const founding =
      keepsSeat || (input.founding && (await countFoundingSeats(trx)) < FOUNDING_SEATS);

    const row = await trx
      .insertInto('app.billingSubscriptions')
      .values({
        userId: input.userId,
        tier: input.tier,
        status: input.status,
        stripeCustomerId: input.stripeCustomerId,
        stripeSubscriptionId: input.stripeSubscriptionId,
        pricePence: input.pricePence,
        founding,
        currentPeriodEnd: input.currentPeriodEnd,
        cancelAtPeriodEnd: input.cancelAtPeriodEnd,
      })
      .onConflict((oc) =>
        oc.column('userId').doUpdateSet({
          tier: input.tier,
          status: input.status,
          stripeCustomerId: input.stripeCustomerId,
          stripeSubscriptionId: input.stripeSubscriptionId,
          pricePence: input.pricePence,
          founding,
          currentPeriodEnd: input.currentPeriodEnd,
          cancelAtPeriodEnd: input.cancelAtPeriodEnd,
          updatedAt: new Date(),
        }),
      )
      .returningAll()
      .executeTakeFirstOrThrow();

    return toRecord(row);
  });
}

export async function get(db: DbHandle, userId: string): Promise<BillingSubscriptionRecord | null> {
  const row = await db
    .selectFrom('app.billingSubscriptions')
    .selectAll()
    .where('userId', '=', userId)
    .executeTakeFirst();
  return row ? toRecord(row) : null;
}

export async function countFoundingSeats(db: DbHandle, now = new Date()): Promise<number> {
  const result = await db
    .selectFrom('app.billingSubscriptions')
    .select(({ fn }) => fn.countAll<number>().as('count'))
    .where('founding', '=', true)
    .where('status', 'not in', ['canceled', 'incomplete_expired'])
    .where('currentPeriodEnd', '>', now.toISOString())
    .executeTakeFirst();
  return Number(result?.count ?? 0);
}

export async function recordUsageWithinLimit(input: {
  userId: string;
  kind: BillingUsageKind;
  since: Date;
  limit: number;
}): Promise<boolean> {
  return runInTransaction(async (trx) => {
    await sql`SELECT pg_advisory_xact_lock(hashtext(${`billing.usage:${input.userId}:${input.kind}`}))`.execute(
      trx,
    );
    const result = await trx
      .selectFrom('app.billingUsageEvents')
      .select(({ fn }) => fn.countAll<number>().as('count'))
      .where('userId', '=', input.userId)
      .where('kind', '=', input.kind)
      .where('createdAt', '>=', input.since.toISOString())
      .executeTakeFirst();
    if (Number(result?.count ?? 0) >= input.limit) return false;
    await trx
      .insertInto('app.billingUsageEvents')
      .values({ userId: input.userId, kind: input.kind })
      .execute();
    return true;
  });
}

export async function recordUsage(
  db: DbHandle,
  input: { userId: string; kind: BillingUsageKind },
): Promise<void> {
  await db
    .insertInto('app.billingUsageEvents')
    .values({ userId: input.userId, kind: input.kind })
    .execute();
}

export async function usageCount(
  db: DbHandle,
  input: { userId: string; kind: BillingUsageKind; since: Date },
): Promise<number> {
  const result = await db
    .selectFrom('app.billingUsageEvents')
    .select(({ fn }) => fn.countAll<number>().as('count'))
    .where('userId', '=', input.userId)
    .where('kind', '=', input.kind)
    .where('createdAt', '>=', input.since.toISOString())
    .executeTakeFirst();
  return Number(result?.count ?? 0);
}

export const BillingRepository = {
  save,
  get,
  getOsmiumMembership,
  grantOsmiumMembership,
  revokeOsmiumMembership,
  countFoundingSeats,
  recordUsageWithinLimit,
  recordUsage,
  usageCount,
};

export { parseUsageKind, parseStatus, parseTier };
