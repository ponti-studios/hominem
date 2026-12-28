import { queryKeys } from '@hominem/rpc';

import { useFinanceQuery } from '~/modules/finance/lib/api';

export function useRunwaySettings() {
  return useFinanceQuery(queryKeys.finance.runway.settings, ({ finance }) =>
    finance.runway.settings.$get().then((response) => response.json()),
  );
}
