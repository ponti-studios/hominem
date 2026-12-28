import { queryKeys } from '@hominem/rpc';
import type { TopMerchantsOutput } from '@hominem/rpc/finance';

import { useFinanceQuery } from '~/modules/finance/lib/api';

type UseFinanceTopMerchantsParams = {
  from?: string | undefined;
  to?: string | undefined;
  account?: string | undefined;
  tag?: string | undefined;
  limit?: number | undefined;
  currency?: string | undefined;
};

export function useFinanceTopMerchants({
  from,
  to,
  account,
  tag,
  limit,
  currency,
}: UseFinanceTopMerchantsParams) {
  return useFinanceQuery<TopMerchantsOutput>(
    queryKeys.finance.analyze.topMerchants({ from, to, account, tag, limit, currency }),
    ({ finance }) =>
      finance.analyze['top-merchants']
        .$get({
          query: {
            ...(from ? { from } : {}),
            ...(to ? { to } : {}),
            ...(account ? { account } : {}),
            ...(tag ? { tag } : {}),
            ...(currency ? { currency } : {}),
            ...(typeof limit === 'number' ? { limit: String(limit) } : {}),
          },
        })
        .then((r) => r.json()),
    {
      staleTime: 5 * 60 * 1000,
    },
  );
}
