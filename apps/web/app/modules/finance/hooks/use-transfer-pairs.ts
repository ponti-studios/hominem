import { useQueryClient } from '@tanstack/react-query';

import { useFinanceMutation, useFinanceQuery } from '~/modules/finance/lib/api';

/** Pairs of transfer transactions that look like one move between your own accounts. */
export function useTransferPairs() {
  const query = useFinanceQuery(['finance', 'transfer-pairs'], ({ finance }) =>
    finance.ledger.transfers.$get({ query: {} }).then((response) => response.json()),
  );
  return { ...query, pairs: query.data?.pairs ?? [] };
}

/** Link two transactions as the two halves of one transfer. */
export function useLinkTransferPair() {
  const queryClient = useQueryClient();
  const mutation = useFinanceMutation<unknown, string[]>(async ({ finance }, ids) => {
    const response = await finance.transactions.transfer.pair.$post({ json: { ids } });
    if (!response.ok) throw new Error('Couldn’t link these two.');
    return response.json();
  });
  return {
    ...mutation,
    link: (ids: string[]) =>
      mutation.mutate(ids, {
        onSuccess: () => queryClient.invalidateQueries({ queryKey: ['finance'] }),
      }),
  };
}
