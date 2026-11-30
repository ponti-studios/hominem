import { db } from '@hominem/db/core';
import {
  removeUsers,
  resetUsers,
  seedAccounts,
  seedCategory,
  seedTag,
} from '@hominem/finance-services/test/factory';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { updateFinanceTransactions } from '../../application/finance.transactions-management.service';
import {
  holdTagRows,
  isTransactionLocked,
  openNoteEdit,
} from '../../testkit/fixtures/finance-row-lock';
import { structuredContent } from '../../testkit/fixtures/mcp-content';
import { callTool, type McpToolResult } from '../tool-registry';
import './finance';

const userId = 'f3710000-0000-4000-8000-000000000001';
const accountId = 'f3710001-0000-4000-8000-000000000001';
// Replace looks at every row a person owns, so its race needs a user with no earlier hand edits.
const replacerId = 'f3710000-0000-4000-8000-000000000002';
const replacerAccountId = 'f3710001-0000-4000-8000-000000000002';

type Content = Record<string, unknown> & {
  created?: number;
  updated?: number;
  transactions?: Array<Record<string, unknown>>;
};

const content = structuredContent<Content>;

function bankRow(externalId: string, overrides: Record<string, unknown> = {}) {
  return {
    postedOn: '2026-11-02',
    account: accountId,
    description: `Purchase ${externalId}`,
    amountCents: -1000,
    currencyCode: 'USD',
    source: 'plaid',
    externalId,
    category: 'Bank category',
    tags: ['bank-tag'],
    notes: 'Bank note',
    ...overrides,
  };
}

async function importRows(rows: object[], options: Record<string, unknown> = {}) {
  return callTool(userId, 'finance_transactions_import', { transactions: rows, ...options });
}

async function find(externalId: string) {
  const result = content(
    await callTool(userId, 'finance_transaction_search', { query: `Purchase ${externalId}` }),
  );
  return result.transactions?.[0];
}

async function setBy(externalId: string) {
  return db
    .selectFrom('app.financeTransactions')
    .select(['id', 'categorySetBy', 'notesSetBy', 'tagsSetBy'])
    .where('userId', '=', userId)
    .where('externalId', '=', externalId)
    .executeTakeFirstOrThrow();
}

beforeAll(async () => {
  await resetUsers(userId, replacerId);
  await seedAccounts(userId, [
    { id: accountId, name: 'Hand Edit Checking' },
    { id: replacerAccountId, userId: replacerId, name: 'Replace Checking' },
  ]);
});

afterAll(() => removeUsers(userId, replacerId));

describe('hand edits always win', () => {
  it('refreshes values an import set when overwrite is on', async () => {
    await importRows([bankRow('machine')]);
    expect(await setBy('machine')).toMatchObject({
      categorySetBy: 'import',
      notesSetBy: 'import',
      tagsSetBy: 'import',
    });

    const next = bankRow('machine', {
      category: 'Newer category',
      tags: ['newer-tag'],
      notes: 'Newer note',
    });
    const result = content(await importRows([next], { overwriteAnnotations: true }));

    expect(result).toMatchObject({ created: 0, updated: 1 });
    expect(await find('machine')).toMatchObject({
      categoryName: 'Newer category',
      tags: ['newer-tag'],
      notes: 'Newer note',
    });
  });

  it.each(['plaid', 'copilot-money'])(
    'keeps a bulk edit through a %s re-import with overwrite on',
    async (source) => {
      const externalId = `bulk-${source}`;
      await importRows([bankRow(externalId, { source })]);
      const { id } = await setBy(externalId);
      const category = await seedCategory({ userId, name: `Mine ${source}` });
      const tag = await seedTag({ ownerUserid: userId, name: `mine-${source}`, path: source[0]! });
      await updateFinanceTransactions(userId, [id], {
        action: 'category',
        categoryId: category.id,
        tagIds: [tag.id],
      });
      await updateFinanceTransactions(userId, [id], { action: 'notes', value: 'My note' });

      const replay = bankRow(externalId, { source });
      const preview = content(
        await importRows([replay], { overwriteAnnotations: true, dryRun: true }),
      );
      const result = content(await importRows([replay], { overwriteAnnotations: true }));

      expect(preview).toMatchObject({ created: 0, updated: 0 });
      expect(result).toMatchObject({ created: 0, updated: 0 });
      expect(await find(externalId)).toMatchObject({
        categoryName: `Mine ${source}`,
        tags: [`mine-${source}`],
        notes: 'My note',
      });
    },
  );

  it('keeps the tags when only the category changes', async () => {
    await importRows([bankRow('category-only')]);
    const { id } = await setBy('category-only');
    const category = await seedCategory({ userId, name: 'Only the category' });

    await updateFinanceTransactions(userId, [id], { action: 'category', categoryId: category.id });

    expect(await find('category-only')).toMatchObject({
      categoryName: 'Only the category',
      tags: ['bank-tag'],
    });
    expect(await setBy('category-only')).toMatchObject({
      categorySetBy: 'person',
      tagsSetBy: 'import',
    });
  });

  it('counts a single upsert as a person, including a cleared note', async () => {
    await importRows([bankRow('upsert')]);
    await callTool(userId, 'finance_transaction_upsert', bankRow('upsert', { notes: null }));
    expect(await setBy('upsert')).toMatchObject({
      categorySetBy: 'import',
      notesSetBy: 'person',
      tagsSetBy: 'import',
    });

    await importRows([bankRow('upsert', { category: 'Refreshed' })], {
      overwriteAnnotations: true,
    });

    expect(await find('upsert')).toMatchObject({ categoryName: 'Refreshed', notes: null });
  });

  it('leaves a value unclaimed when an import brings nothing', async () => {
    await importRows([bankRow('empty', { category: null, tags: [], notes: null })]);
    expect(await setBy('empty')).toMatchObject({
      categorySetBy: null,
      notesSetBy: null,
      tagsSetBy: null,
    });
  });

  it('keeps a hand edit saved while an overwriting import is waiting to write', async () => {
    await importRows([bankRow('race')]);
    const { id } = await setBy('race');
    const edit = await openNoteEdit(userId, id, 'Typed mid-sync');
    let pending: Promise<McpToolResult> | undefined;
    try {
      pending = importRows([bankRow('race', { notes: 'Late bank note', amountCents: -2000 })], {
        overwriteAnnotations: true,
      });
      expect(await edit.waitForBlockedWriter()).toBe(true);
      await edit.commit();
      await pending;
    } finally {
      await edit.release();
      await pending;
    }

    expect(await find('race')).toMatchObject({ amount: -20, notes: 'Typed mid-sync' });
    expect(await setBy('race')).toMatchObject({ notesSetBy: 'person' });
  });

  it('holds the row while an import replaces tags, so a hand edit waits its turn', async () => {
    await importRows([bankRow('tag-race')]);
    const { id } = await setBy('tag-race');
    const blocker = await holdTagRows(id);
    let pending: Promise<McpToolResult> | undefined;
    try {
      pending = importRows([bankRow('tag-race', { tags: ['late-bank-tag'] })], {
        overwriteAnnotations: true,
      });
      expect(await blocker.waitForBlockedWriter()).toBe(true);
      expect(await isTransactionLocked(id)).toBe(true);
      await blocker.commit();
      await pending;
    } finally {
      await blocker.release();
      await pending;
    }

    expect(await find('tag-race')).toMatchObject({ tags: ['late-bank-tag'] });
  });

  it('refuses a replace when a hand edit lands while it is waiting to delete', async () => {
    const row = bankRow('replace-race', { account: replacerAccountId });
    await callTool(replacerId, 'finance_transactions_import', { transactions: [row] });
    const { id } = await db
      .selectFrom('app.financeTransactions')
      .select('id')
      .where('userId', '=', replacerId)
      .executeTakeFirstOrThrow();
    const edit = await openNoteEdit(replacerId, id, 'Typed mid-replace');
    let outcome: Promise<unknown> | undefined;
    try {
      // Settle into a value right away, so the rejection is never left unhandled.
      outcome = callTool(replacerId, 'finance_transactions_import', {
        transactions: [row],
        mode: 'replace',
        iUnderstand: true,
      }).catch((error: unknown) => error);
      expect(await edit.waitForBlockedWriter()).toBe(true);
      await edit.commit();
      expect(String(await outcome)).toContain('carry hand edits');
    } finally {
      await edit.release();
      await outcome;
    }

    const rows = await db
      .selectFrom('app.financeTransactions')
      .select(['id', 'notes'])
      .where('userId', '=', replacerId)
      .execute();
    expect(rows).toEqual([{ id, notes: 'Typed mid-replace' }]);
  });

  it.each([{ dryRun: true }, { dryRun: false }])(
    'refuses a replace that would delete hand edits (dryRun: $dryRun)',
    async ({ dryRun }) => {
      const externalId = `replace-${dryRun}`;
      await callTool(userId, 'finance_transaction_upsert', bankRow(externalId));

      const replace = importRows([bankRow('replacement')], {
        mode: 'replace',
        iUnderstand: true,
        dryRun,
      });

      await expect(replace).rejects.toThrow('carry hand edits');
      expect(await find(externalId)).toBeDefined();
    },
  );
});
