import { useState } from 'react';

/** Spins only for a pull, not each time a change refetches the screen in the background. */
export function usePullToRefresh(...refetches: (() => Promise<unknown>)[]) {
  const [refreshing, setRefreshing] = useState(false);
  return {
    onRefresh: () => {
      setRefreshing(true);
      void Promise.allSettled(refetches.map((refetch) => refetch())).then(() =>
        setRefreshing(false),
      );
    },
    refreshing,
  };
}
