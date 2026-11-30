import { runInTransaction } from '@hominem/db/core';
import { FinanceCategoryRepository } from '@hominem/db/finance';

export const PERSONAL_FINANCE_CATEGORY_SEED = {
  version: 'personal-finance-v1',
  categories: [
    'Income',
    'Housing',
    'Utilities',
    'Internet & Phone',
    'Groceries',
    'Dining Out',
    'Transportation',
    'Fuel',
    'Vehicle',
    'Healthcare',
    'Insurance',
    'Personal Care',
    'Household',
    'Furniture & Appliances',
    'Clothing',
    'Electronics',
    'Entertainment',
    'Subscriptions',
    'Travel',
    'Education',
    'Childcare',
    'Pet Care',
    'Gifts & Donations',
    'Taxes',
    'Professional Services',
    'Bank Fees',
    'Debt Payments',
    'Investments',
    'Savings',
    'Transfers',
    'Adjustments',
    'Uncategorized',
  ],
} as const;

export interface FinanceCategorySeedResult {
  version: (typeof PERSONAL_FINANCE_CATEGORY_SEED)['version'];
  added: string[];
  existing: string[];
}

export async function seedFinanceCategories(userId: string): Promise<FinanceCategorySeedResult> {
  return runInTransaction(async (trx) => {
    const added: string[] = [];
    const existing: string[] = [];

    for (const name of PERSONAL_FINANCE_CATEGORY_SEED.categories) {
      const { created } = await FinanceCategoryRepository.findOrCreate(trx, userId, name);
      (created ? added : existing).push(name);
    }

    return {
      version: PERSONAL_FINANCE_CATEGORY_SEED.version,
      added,
      existing,
    };
  });
}
