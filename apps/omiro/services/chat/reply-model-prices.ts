import {
  fetchReplyModelPrices as fetchLivePrices,
  replyModelPricesSchema,
  type ReplyModelPrices,
} from '@hominem/ai/reply-model-prices';

import { storage } from '~/services/storage/mmkv';

const PRICES_KEY = 'chat_reply_model_prices';

/** Prices seen last time, or none before the first successful fetch. */
export function cachedReplyModelPrices(): ReplyModelPrices {
  const raw = storage.getString(PRICES_KEY);
  if (!raw) {
    return {};
  }
  try {
    const parsed = replyModelPricesSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

/** Fetches live prices (shared with Thames in @hominem/ai) and remembers the answer. */
export async function fetchReplyModelPrices(signal?: AbortSignal): Promise<ReplyModelPrices> {
  const prices = await fetchLivePrices(signal);
  storage.set(PRICES_KEY, JSON.stringify(prices));
  return prices;
}
