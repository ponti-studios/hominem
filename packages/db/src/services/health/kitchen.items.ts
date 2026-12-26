import { sql, type Selectable } from 'kysely';

import { ConflictError, NotFoundError } from '../../errors';
import type { DbHandle } from '../../transaction';
import type { AppHealthKitchenStock } from '../../types/database';
import { KITCHEN_UNITS, type KitchenStock, type NewKitchenItem } from './health.contracts';
import { once, requirePrecision, writeKitchen } from './kitchen.write';

type ItemRef = { userId: string; itemId: string };

const nameKey = (name: string) => name.toLowerCase().replace(/\s+/g, ' ');

export function addKitchenItem({
  userId,
  key,
  item,
}: {
  userId: string;
  key: string;
  item: NewKitchenItem;
}): Promise<KitchenStock> {
  return writeKitchen(async (trx) => {
    await once(trx, { userId, key, request: { kind: 'item', ...item } }, async () => {
      requirePrecision(item.quantity, item.unit);
      const added = await trx
        .insertInto('app.healthKitchenStock')
        .values({
          ownerUserid: userId,
          name: item.name,
          nameKey: nameKey(item.name),
          unit: item.unit,
          quantity: String(item.quantity),
        })
        .onConflict((oc) => oc.columns(['ownerUserid', 'nameKey']).doNothing())
        .returning('id')
        .executeTakeFirst();
      if (!added) throw new ConflictError('That item is already in stock. Use Add stock instead.');
    });
    const row = await trx
      .selectFrom('app.healthKitchenStock')
      .selectAll()
      .where('ownerUserid', '=', userId)
      .where('nameKey', '=', nameKey(item.name))
      .executeTakeFirstOrThrow();
    return toKitchenStock(row);
  });
}

export function recountKitchenItem({
  userId,
  itemId,
  key,
  quantity,
}: ItemRef & { key: string; quantity: number }): Promise<KitchenStock> {
  return writeKitchen(async (trx) => {
    const request = { kind: 'recount', item: itemId, quantity };
    await once(trx, { userId, key, request }, async () => {
      const item = await findKitchenItem(trx, { userId, itemId });
      requirePrecision(quantity, item.unit);
      await setQuantity(trx, item.id, String(quantity));
    });
    return toKitchenStock(await findKitchenItem(trx, { userId, itemId }));
  });
}

export function restockKitchenItem({
  userId,
  itemId,
  key,
  amount,
}: ItemRef & { key: string; amount: number }): Promise<KitchenStock> {
  return writeKitchen(async (trx) => {
    const request = { kind: 'restock', item: itemId, amount };
    await once(trx, { userId, key, request }, async () => {
      const item = await findKitchenItem(trx, { userId, itemId });
      requirePrecision(amount, item.unit);
      if (Number(item.quantity) + amount > 1_000_000_000) {
        throw new ConflictError('Quantity is too large.');
      }
      await setQuantity(trx, item.id, sql`quantity + ${amount}`);
    });
    return toKitchenStock(await findKitchenItem(trx, { userId, itemId }));
  });
}

export async function findKitchenItem(trx: DbHandle, { userId, itemId }: ItemRef) {
  const item = await trx
    .selectFrom('app.healthKitchenStock')
    .selectAll()
    .where('id', '=', itemId)
    .where('ownerUserid', '=', userId)
    .executeTakeFirst();
  if (!item) throw new NotFoundError('Stock item');
  return item;
}

export function toKitchenStock(row: Selectable<AppHealthKitchenStock>): KitchenStock {
  const unit = KITCHEN_UNITS.find((candidate) => candidate === row.unit);
  if (!unit) throw new Error(`Invalid kitchen unit: ${row.unit}`);
  return { id: Number(row.id), name: row.name, unit, quantity: Number(row.quantity) };
}

async function setQuantity(
  trx: DbHandle,
  itemId: string,
  quantity: string | ReturnType<typeof sql<string>>,
) {
  await trx
    .updateTable('app.healthKitchenStock')
    .set({ quantity })
    .where('id', '=', itemId)
    .execute();
}
