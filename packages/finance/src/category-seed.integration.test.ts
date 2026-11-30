import { db } from '@hominem/db/core';
import { isIntegrationDatabaseAvailable } from '@hominem/db/test/utils';
import { expect } from 'vitest';

import { PERSONAL_FINANCE_CATEGORY_SEED, seedFinanceCategories } from './category-seed';
import { financeIntegrationTest } from './test/fixtures';

const describeIntegration = (await isIntegrationDatabaseAvailable())
  ? financeIntegrationTest.describe
  : financeIntegrationTest.describe.skip;

describeIntegration('finance category seed', () => {
  financeIntegrationTest(
    'seeds once without overwriting owner categories',
    async ({ financeFixture }) => {
      await db
        .insertInto('app.financeCategories')
        .values({ userId: financeFixture.ownerId, name: 'groceries' })
        .execute();

      const first = await seedFinanceCategories(financeFixture.ownerId);
      const second = await seedFinanceCategories(financeFixture.ownerId);

      expect(first).toEqual({
        version: 'personal-finance-v1',
        added: PERSONAL_FINANCE_CATEGORY_SEED.categories.filter((name) => name !== 'Groceries'),
        existing: ['Groceries'],
      });
      expect(second).toEqual({
        version: 'personal-finance-v1',
        added: [],
        existing: PERSONAL_FINANCE_CATEGORY_SEED.categories,
      });

      const ownerCategories = await db
        .selectFrom('app.financeCategories')
        .select(['name'])
        .where('userId', '=', financeFixture.ownerId)
        .execute();
      expect(ownerCategories).toHaveLength(PERSONAL_FINANCE_CATEGORY_SEED.categories.length);
      expect(ownerCategories.find(({ name }) => name.toLowerCase() === 'groceries')?.name).toBe(
        'groceries',
      );

      const otherCategories = await db
        .selectFrom('app.financeCategories')
        .select(['id'])
        .where('userId', '=', financeFixture.otherUserId)
        .execute();
      expect(otherCategories).toEqual([]);
    },
  );
});
