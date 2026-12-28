import { queryKeys, useApiClient } from '@hominem/rpc/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useFinanceQuery } from '~/modules/finance/lib/api';

/** Money that left one account and landed in another, waiting for a yes or no. */
export function useTransferPairs() {
  const query = useFinanceQuery(queryKeys.finance.transferPairs, ({ finance }) =>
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
  const client = useApiClient();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: async ({ ids, moved, undo, keepAsTransfer }: TransferAnswer) => {
      const { pair, unlink, dismiss, restore } = client.api.finance.transactions.transfer;
      const response = !undo
        ? await (moved ? pair : dismiss).$post({ json: { ids } })
        : moved
          ? await unlink.$post({ json: { id: ids[0] ?? '', keepAsTransfer } })
          : await restore.$post({ json: { ids } });
      if (!response.ok) throw new Error('Couldn’t save that. Try again.');
      return response.json();
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.finance.all });
    },
  });
  return {
    ...mutation,
    answer: (input: TransferAnswer, onSaved?: () => void) =>
      mutation.mutate(input, {
        onSuccess: () => onSaved?.(),
      }),
  };
}
