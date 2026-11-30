import { randomUUID } from 'node:crypto';

import { afterEach, describe, expect, it } from 'vitest';

import { authDb, db } from '../../db';
import { runInTransaction } from '../../transaction';
import { FinanceCategoryRepository } from './category.repository';

describe('FinanceCategoryRepository', () => {
  const users: string[] = [];

  async function createUser() {
    const id = randomUUID();
    users.push(id);
    await authDb
      .insertInto('user')
      .values({ id, name: 'Category test', email: `${id}@example.com` })
      .execute();
    return id;
  }

  const names = async (userId: string) =>
    (
      await db
        .selectFrom('app.financeCategories')
        .select('name')
        .where('userId', '=', userId)
        .orderBy('name')
        .execute()
    ).map(({ name }) => name);

  afterEach(async () => {
    for (const id of users.splice(0))
      await authDb.deleteFrom('user').where('id', '=', id).execute();
  });

  it('treats case and surrounding spaces as the same name and keeps the first spelling', async () => {
    const owner = await createUser();
    const first = await FinanceCategoryRepository.findOrCreate(db, owner, '  Fuel ');
    const again = await FinanceCategoryRepository.findOrCreate(db, owner, 'FUEL  ');

    expect(first).toMatchObject({ name: 'Fuel', created: true });
    expect(again).toEqual({ id: first.id, name: 'Fuel', created: false });
    expect(await names(owner)).toEqual(['Fuel']);
  });

  it('matches a stored name that has stray spaces', async () => {
    const owner = await createUser();
    await db
      .insertInto('app.financeCategories')
      .values({ userId: owner, name: ' Rent ' })
      .execute();

    expect(await FinanceCategoryRepository.findOrCreate(db, owner, 'rent')).toMatchObject({
      created: false,
    });
    expect(await names(owner)).toEqual([' Rent ']);
  });

  it('creates exactly one row when many callers race', async () => {
    const owner = await createUser();
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        FinanceCategoryRepository.findOrCreate(db, owner, i % 2 ? 'groceries' : ' Groceries '),
      ),
    );

    expect(new Set(results.map(({ id }) => id)).size).toBe(1);
    expect(results.filter(({ created }) => created)).toHaveLength(1);
    expect(await names(owner)).toHaveLength(1);
  });

  it('keeps each owner separate', async () => {
    const owner = await createUser();
    const other = await createUser();
    const mine = await FinanceCategoryRepository.findOrCreate(db, owner, 'Travel');
    const theirs = await FinanceCategoryRepository.findOrCreate(db, other, 'Travel');

    expect(theirs.created).toBe(true);
    expect(theirs.id).not.toBe(mine.id);
    expect(await FinanceCategoryRepository.findByName(db, owner, 'travel')).toEqual({
      id: mine.id,
      name: 'Travel',
    });
  });

  it("rolls back with the caller's transaction", async () => {
    const owner = await createUser();
    await expect(
      runInTransaction(async (trx) => {
        await FinanceCategoryRepository.findOrCreate(trx, owner, 'Temporary');
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');

    expect(await names(owner)).toEqual([]);
  });

  it('rejects a blank name', async () => {
    const owner = await createUser();
    await expect(FinanceCategoryRepository.findOrCreate(db, owner, '   ')).rejects.toThrow(
      'Category name is required',
    );
    expect(await names(owner)).toEqual([]);
  });
});
