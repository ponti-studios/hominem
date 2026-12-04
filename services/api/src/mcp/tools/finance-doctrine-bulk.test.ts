import { db, pool, sql } from '@hominem/db/core';
import {
  removeUsers,
  resetUsers,
  seedAccount,
  seedCategory,
  seedTagOn,
  seedTransactions,
} from '@hominem/finance-services/test/factory';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { structuredContent } from '../../testkit/fixtures/mcp-content';
import { callTool } from '../tool-registry';
import './finance';

const userId = 'f2000140-0000-4000-8000-000000000001';
const otherUserId = 'f2000140-0000-4000-8000-000000000002';

type Rule = { matchMode: string; pattern: string; category?: string; tags?: string[] };
type Suggest = {
  totals: { merchantRules: number; tagRules: number };
  merchantRules: Rule[];
  tagRules: Rule[];
  mixed: Array<{ merchant: string }>;
  unmatched: Array<{ merchant: string }>;
  coverage: { uncategorized: number; coveredNow: number; coveredWithSuggestions: number };
};
type Extend = {
  status: string;
  added: { merchantRules: number; tagRules: number };
  shadowed: string[];
};
type Recategorize = {
  hasDoctrine: boolean;
  scanned: number;
  matched: number;
  updated: number;
  tagged: number;
  byCategory: Array<{ name: string; count: number }>;
  unknownCategories: Array<{ name: string; count: number }>;
};

const suggest = async (user: string, input = {}) =>
  structuredContent<Suggest>(await callTool(user, 'finance_doctrine_suggest', input));
const extend = async (user: string, input: object) =>
  structuredContent<Extend>(await callTool(user, 'finance_doctrine_extend', input));
const recategorize = async (user: string, input: object) =>
  structuredContent<Recategorize>(await callTool(user, 'finance_recategorize', input));

type Row = { merchant: string; categoryId?: string; setBy?: 'person' | 'rule'; amount?: number };

async function seedLedger(user: string) {
  const account = await seedAccount({ userId: user, name: `Current ${user.slice(-4)}` });
  const category = async (name: string) => (await seedCategory({ userId: user, name })).id;
  const food = await category('Food');
  const pet = await category('Pet');
  const shopping = await category('Shopping');
  const open = await category('Uncategorized');
  const seed = (rows: Row[]) =>
    seedTransactions(
      user,
      rows.map((row, index) => ({
        accountId: account.id,
        postedOn: `2026-11-${String((index % 27) + 1).padStart(2, '0')}`,
        amount: row.amount ?? -5,
        description: row.merchant,
        merchantName: row.merchant,
        categoryId: row.categoryId ?? open,
        categorySetBy: row.setBy ?? null,
      })),
    );
  return { seed, food, pet, shopping, open };
}

const categoriesOf = async (user: string, merchant: string) =>
  (
    await db
      .selectFrom('app.financeTransactions as t')
      .innerJoin('app.financeCategories as c', 'c.id', 't.categoryId')
      .select(['c.name', 't.categorySetBy', 't.tagsSetBy'])
      .where('t.userId', '=', user)
      .where('t.merchantName', '=', merchant)
      .orderBy('c.name')
      .orderBy('t.categorySetBy')
      .execute()
  ).map((row) => [row.name, row.categorySetBy, row.tagsSetBy]);

beforeEach(async () => {
  await resetUsers(userId, otherUserId);
});

afterAll(() => removeUsers(userId, otherUserId));

describe('finance_doctrine_suggest', () => {
  it('proposes rules only where history agrees, and reports the rest', async () => {
    const { seed, food, pet, shopping } = await seedLedger(userId);
    const cafe = await seed([
      { merchant: 'Bean Cafe', categoryId: food },
      { merchant: 'Bean Cafe', categoryId: food },
      { merchant: 'Bean Cafe' },
      { merchant: 'Everything Store', categoryId: shopping },
      { merchant: 'Everything Store', categoryId: pet },
      { merchant: 'Everything Store' },
      { merchant: 'New Place' },
      { merchant: 'Once Only', categoryId: food },
    ]);
    await seedTagOn({ ownerUserid: userId, name: 'Coffee Out' }, [cafe[0]!.id, cafe[1]!.id]);

    const found = await suggest(userId);

    expect(found.merchantRules).toEqual([
      expect.objectContaining({ matchMode: 'exact', pattern: 'bean cafe', category: 'Food' }),
    ]);
    expect(found.tagRules).toEqual([
      expect.objectContaining({ pattern: 'bean cafe', tags: ['Coffee Out'] }),
    ]);
    expect(found.mixed?.map((row) => row.merchant)).toEqual(['everything store']);
    expect(found.unmatched?.map((row) => row.merchant)).toEqual(['new place']);
    expect(found.coverage).toEqual({ uncategorized: 3, coveredNow: 0, coveredWithSuggestions: 1 });
  });

  it("learns nothing from another user's history", async () => {
    const { seed, food } = await seedLedger(userId);
    await seed([
      { merchant: 'Bean Cafe', categoryId: food },
      { merchant: 'Bean Cafe', categoryId: food },
    ]);

    expect((await suggest(otherUserId)).totals).toEqual({ merchantRules: 0, tagRules: 0 });
  });
});

describe('finance_doctrine_extend', () => {
  it('saves suggestions and chosen rules without the caller re-sending the doctrine', async () => {
    const { seed, food } = await seedLedger(userId);
    await seed([
      { merchant: 'Bean Cafe', categoryId: food },
      { merchant: 'Bean Cafe', categoryId: food },
      { merchant: 'Skip Me', categoryId: food },
      { merchant: 'Skip Me', categoryId: food },
    ]);
    const input = {
      excludeMerchants: ['Skip Me'],
      merchantRules: [{ matchMode: 'exact', pattern: 'New Place', category: 'Pet' }],
    };

    expect(await extend(userId, { ...input, dryRun: true })).toMatchObject({
      added: { merchantRules: 2, tagRules: 0 },
    });
    expect(
      structuredContent<{ doctrine: unknown }>(await callTool(userId, 'finance_doctrine_get', {}))
        .doctrine,
    ).toBeNull();

    expect(await extend(userId, input)).toMatchObject({ status: 'created' });
    expect(await extend(userId, input)).toMatchObject({
      status: 'unchanged',
      added: { merchantRules: 0, tagRules: 0 },
    });
    expect(
      await extend(userId, {
        includeSuggestions: false,
        merchantRules: [{ pattern: 'bean', category: 'Shopping' }],
      }),
    ).toMatchObject({ added: { merchantRules: 1 }, shadowed: [] });
    expect(
      await extend(userId, {
        includeSuggestions: false,
        merchantRules: [{ matchMode: 'exact', pattern: 'Bean Cafe', category: 'Pet' }],
        dryRun: true,
      }),
    ).toMatchObject({ added: { merchantRules: 0 }, shadowed: ['Bean Cafe'] });
  });
});

describe('finance_recategorize', () => {
  const rules = {
    includeSuggestions: false,
    merchantRules: [
      { matchMode: 'exact', pattern: 'Bean Cafe', category: 'food' },
      { matchMode: 'exact', pattern: 'Ghost', category: 'Not A Category' },
    ],
    tagRules: [{ matchMode: 'exact', pattern: 'Bean Cafe', tags: ['Coffee Out'] }],
  };

  it('previews without writing, then files only what nobody set', async () => {
    const { seed } = await seedLedger(userId);
    await seed([
      { merchant: 'Bean Cafe' },
      { merchant: 'Bean Cafe', setBy: 'person' },
      { merchant: 'Ghost' },
      { merchant: 'No Rule' },
    ]);
    await extend(userId, rules);

    expect(await recategorize(userId, { dryRun: true })).toMatchObject({
      hasDoctrine: true,
      scanned: 3,
      matched: 1,
      updated: 0,
      unknownCategories: [{ name: 'Not A Category', count: 1 }],
    });
    expect(await categoriesOf(userId, 'Bean Cafe')).toEqual([
      ['Uncategorized', 'person', null],
      ['Uncategorized', null, null],
    ]);

    expect(await recategorize(userId, { dryRun: false })).toMatchObject({ updated: 1, tagged: 1 });
    expect(await categoriesOf(userId, 'Bean Cafe')).toEqual([
      ['Food', 'rule', 'rule'],
      ['Uncategorized', 'person', null],
    ]);
    expect(await recategorize(userId, { dryRun: false })).toMatchObject({ updated: 0 });
  });

  it("never touches another user's transactions", async () => {
    const mine = await seedLedger(userId);
    const theirs = await seedLedger(otherUserId);
    await mine.seed([{ merchant: 'Bean Cafe' }]);
    await theirs.seed([{ merchant: 'Bean Cafe' }]);
    await extend(userId, rules);

    await recategorize(userId, { dryRun: false });

    expect(await categoriesOf(otherUserId, 'Bean Cafe')).toEqual([['Uncategorized', null, null]]);
  });
});

describe('a bulk job takes a fixed number of requests', () => {
  it('learns, saves and backfills 300 merchants in three calls and the same database connections as 3', async () => {
    const run = async (merchants: number) => {
      await resetUsers(userId);
      const { seed, food } = await seedLedger(userId);
      await seed(
        Array.from({ length: merchants }, (_, index) => [
          { merchant: `Shop ${index}`, categoryId: food },
          { merchant: `Shop ${index}`, categoryId: food },
          { merchant: `Shop ${index}` },
        ]).flat(),
      );
      const queries = vi.spyOn(pool, 'connect');
      const found = await suggest(userId);
      const saved = await extend(userId, {});
      const filled = await recategorize(userId, { dryRun: false });
      const connections = queries.mock.calls.length;
      queries.mockRestore();
      expect(found.totals?.merchantRules).toBe(merchants);
      expect(saved.added?.merchantRules).toBe(merchants);
      expect(filled.updated).toBe(merchants);
      return connections;
    };

    expect(await run(300)).toBe(await run(3));
    const { rows } = await sql<{ left: string }>`
      select count(*) as left from app.finance_transactions t
      join app.finance_categories c on c.id = t.category_id
      where t.user_id = ${userId} and c.name = 'Uncategorized'`.execute(db);
    expect(Number(rows[0]!.left)).toBe(0);
  }, 60_000);
});
