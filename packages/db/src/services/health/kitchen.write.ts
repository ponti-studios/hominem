// Every kitchen write runs one at a time, and a retried request is applied once.
import { isDeepStrictEqual } from 'node:util';

import { sql } from 'kysely';

import { ConflictError, ValidationError } from '../../errors';
import { runInTransaction, type DbHandle } from '../../transaction';
import type { JsonValue } from '../../types/database';

const KITCHEN_LOCK_KEY = 753067219814;

export function writeKitchen<T>(write: (trx: DbHandle) => Promise<T>): Promise<T> {
  return runInTransaction(async (trx) => {
    await sql`select pg_advisory_xact_lock(${KITCHEN_LOCK_KEY})`.execute(trx);
    return write(trx);
  });
}

/** Runs `apply` the first time a key is seen. The same key with another request is refused. */
export async function once(
  trx: DbHandle,
  { userId, key, request }: { userId: string; key: string; request: JsonValue },
  apply: () => Promise<void>,
) {
  const prior = await trx
    .selectFrom('app.healthKitchenOperations')
    .select('request')
    .where('id', '=', key)
    .where('ownerUserid', '=', userId)
    .executeTakeFirst();
  if (prior) {
    if (isDeepStrictEqual(prior.request, request)) return;
    throw new ConflictError('This request ID already belongs to another edit.');
  }
  await trx
    .insertInto('app.healthKitchenOperations')
    .values({ id: key, ownerUserid: userId, request })
    .execute();
  await apply();
}

export function requirePrecision(amount: number, unit: string) {
  const precise =
    unit === 'packs' ? Math.round(amount * 1000) / 1000 === amount : Number.isInteger(amount);
  if (!precise) {
    throw new ValidationError(
      'Use whole grams, millilitres or counts, or up to three decimal places for packs.',
    );
  }
}
