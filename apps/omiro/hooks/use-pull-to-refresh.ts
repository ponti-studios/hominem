import { useState } from 'react';

/** Spins only for a pull. A query also refetches after every save, which should stay quiet. */
export function usePullToRefresh(refresh: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false);
  return {
    onRefresh: () => {
      setRefreshing(true);
      void refresh().finally(() => setRefreshing(false));
    },
    refreshing,
  };
}
