import type { Kysely, Transaction } from 'kysely';

import { db } from './db';
import type { Database } from './db';

export type TransactionHandle = Transaction<Database>;

export type DbHandle = Kysely<Database> | TransactionHandle;

export async function runInTransaction<T>(fn: (trx: TransactionHandle) => Promise<T>): Promise<T> {
  return db.transaction().execute(fn);
}
