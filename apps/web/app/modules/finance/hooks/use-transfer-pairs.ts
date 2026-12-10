import { useQueryClient } from '@tanstack/react-query';

import { useFinanceMutation, useFinanceQuery } from '~/modules/finance/lib/api';

/** Money that left one account and landed in another, waiting for a yes or no. */
export function useTransferPairs() {
  const query = useFinanceQuery(['finance', 'transfer-pairs'], ({ finance }) =>
    finance.ledger.transfers.$get({ query: {} }).then((response) => response.json()),
  );
  return { ...query, pairs: query.data?.pairs ?? [] };
}

export type TransferAnswer = {
  ids: string[];
  /** Yes, I moved this money. */
  moved: boolean;
  /** Take that answer back. */
  undo?: boolean;
  /** Legs that were transfers before the "yes", so undoing it leaves them that way. */
  keepAsTransfer?: string[];
};

/** Yes links the two transactions as one transfer. No means never ask about them again. */
export function useAnswerTransferPair() {
  const queryClient = useQueryClient();
  const mutation = useFinanceMutation<unknown, TransferAnswer>(
    async ({ finance }, { ids, moved, undo, keepAsTransfer }) => {
      const { pair, unlink, dismiss, restore } = finance.transactions.transfer;
      const response = !undo
        ? await (moved ? pair : dismiss).$post({ json: { ids } })
        : moved
          ? await unlink.$post({ json: { id: ids[0] ?? '', keepAsTransfer } })
          : await restore.$post({ json: { ids } });
      if (!response.ok) throw new Error('Couldn’t save that. Try again.');
      return response.json();
    },
  );
  return {
    ...mutation,
    answer: (input: TransferAnswer, onSaved?: () => void) =>
      mutation.mutate(input, {
        onSuccess: () => {
          onSaved?.();
          return queryClient.invalidateQueries({ queryKey: ['finance'] });
        },
      }),
  };
}
