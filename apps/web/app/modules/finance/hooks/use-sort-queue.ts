import { useQueryClient } from '@tanstack/react-query';

import { useFinanceMutation, useFinanceQuery } from '~/modules/finance/lib/api';

/** Transactions with no category, grouped by merchant, biggest money first. */
export function useSortQueue() {
  const query = useFinanceQuery(['finance', 'sort'], ({ finance }) =>
    finance.transactions.sort.$get().then((response) => response.json()),
  );
  return {
    ...query,
    groups: query.data?.groups ?? [],
    categories: query.data?.categories ?? [],
  };
}

/** What was filed and what it was before, which is all it takes to undo it. */
export type Filed = {
  categoryId: string;
  previous: {
    id: string;
    categoryId: string | null;
    categorySetBy: 'person' | 'rule' | 'import' | null;
  }[];
};

export function useSortActions() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['finance'] });
  const file = useFinanceMutation<Filed, { ids: string[]; categoryId: string }>(
    async ({ finance }, json) => {
      const response = await finance.transactions.sort.$post({ json });
      if (!response.ok) throw new Error('Couldn’t save that. Try again.');
      const { categoryId, previous } = await response.json();
      return {
        categoryId,
        previous: previous.map(({ id, categoryId: was, categorySetBy }) => ({
          id,
          categoryId: was,
          categorySetBy:
            categorySetBy === 'person' || categorySetBy === 'rule' || categorySetBy === 'import'
              ? categorySetBy
              : null,
        })),
      };
    },
  );
  const undo = useFinanceMutation<unknown, Filed>(async ({ finance }, json) => {
    const response = await finance.transactions.sort.undo.$post({ json });
    if (!response.ok) throw new Error('Couldn’t undo that. Try again.');
    return response.json();
  });
  return {
    file: (input: { ids: string[]; categoryId: string }, onSaved: (filed: Filed) => void) =>
      file.mutate(input, {
        onSuccess: (filed) => {
          onSaved(filed);
          return refresh();
        },
      }),
    undo: (input: Filed, onSaved: () => void) =>
      undo.mutate(input, {
        onSuccess: () => {
          onSaved();
          return refresh();
        },
      }),
    isPending: file.isPending || undo.isPending,
    error: file.error ?? undo.error,
  };
}
