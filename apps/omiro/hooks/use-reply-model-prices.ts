import type { ReplyModelPrices } from '@hominem/ai/reply-model-prices';
import { useQuery } from '@tanstack/react-query';

import { cachedReplyModelPrices, fetchReplyModelPrices } from '~/services/chat/reply-model-prices';

const NO_PRICES: ReplyModelPrices = {};

/**
 * What each reply model costs. Shows the last prices we saw right away and swaps in OpenRouter's
 * live ones when they arrive; a failed fetch just leaves the saved ones on screen.
 */
export function useReplyModelPrices(enabled: boolean): ReplyModelPrices {
  const { data } = useQuery({
    queryKey: ['reply-model-prices'],
    queryFn: ({ signal }) => fetchReplyModelPrices(signal),
    enabled,
    staleTime: 60 * 60 * 1000,
    retry: false,
    placeholderData: () => cachedReplyModelPrices(),
  });
  return data ?? NO_PRICES;
}
