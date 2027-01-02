import type { TransferPairsOutput } from '@hominem/rpc/finance';
import { queryKeys, useApiClient } from '@hominem/rpc/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { transferPairsSchema, type TransferPair } from './finance-schema';

/** Money that left one account and landed in another, waiting for a yes or no. */
export function useTransferPairs() {
  const client = useApiClient();
  return useQuery<TransferPair[]>({
    queryKey: queryKeys.finance.transferPairs,
    queryFn: async () => {
      const response = await client.api.finance.ledger.transfers.$get({ query: {} });
      const body: TransferPairsOutput = transferPairsSchema.parse(await response.json());
      return body.pairs;
    },
  });
}

export interface TransferAnswer {
  /** Yes, this was one transfer. No means never ask about the pair again. */
  linked: boolean;
  pair: TransferPair;
  undo?: boolean;
}

export function useAnswerTransfer() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ linked, pair, undo = false }: TransferAnswer) => {
      const { dismiss, pair: link, restore, unlink } = client.api.finance.transactions.transfer;
      const legs = [pair.from, pair.to];
      const ids = legs.map((leg) => leg.transactionId);
      if (undo && linked) {
        // Legs that were transfers before the "yes" stay that way.
        const keepAsTransfer = legs
          .filter((leg) => leg.markedTransfer)
          .map((leg) => leg.transactionId);
        await unlink.$post({ json: { id: pair.from.transactionId, keepAsTransfer } });
        return;
      }
      await (undo ? restore : linked ? link : dismiss).$post({ json: { ids } });
    },
    onSuccess: (_, { pair, undo = false }) => {
      if (!undo) {
        queryClient.setQueryData<TransferPair[]>(queryKeys.finance.transferPairs, (pairs) =>
          pairs?.filter((other) => other.from.transactionId !== pair.from.transactionId),
        );
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.finance.all });
    },
  });
}

/** Links two transactions the finder did not suggest. */
export function useLinkTransfer() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      await client.api.finance.transactions.transfer.pair.$post({ json: { ids } });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.finance.all });
    },
  });
}

export function useUnlinkTransfer() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await client.api.finance.transactions.transfer.unlink.$post({ json: { id } });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.finance.all });
    },
  });
}
