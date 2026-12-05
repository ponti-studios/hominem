import type { BudgetListOutput } from '@hominem/rpc/finance';

import { useFinanceQuery } from '~/modules/finance/lib/api';

export function useBudgets() {
  return useFinanceQuery<BudgetListOutput>(['finance', 'budget', 'list'], async ({ finance }) => {
    const response = await finance.budget.list.$get();
    if (!response.ok) throw new Error('Could not load budgets.');
    return response.json();
  });
}
