import * as z from 'zod';

import { formatPrice, REPLY_MODELS, type ReplyModelPrice } from './reply-models';

/** What each reply model costs, by model id. */
export type ReplyModelPrices = Record<string, ReplyModelPrice>;

const MODELS_URL = 'https://openrouter.ai/api/v1/models';

const finite = z.number().refine(Number.isFinite);

/** The shape apps save between launches, so prices show before the first fetch finishes. */
export const replyModelPricesSchema = z.record(
  z.string(),
  z.object({ inputPerMillion: finite, outputPerMillion: finite }),
);

// Every field is optional because OpenRouter decides what to include.
const modelListSchema = z.looseObject({
  data: z
    .array(
      z.looseObject({
        id: z.string(),
        pricing: z
          .looseObject({ prompt: z.string().nullish(), completion: z.string().nullish() })
          .nullish(),
      }),
    )
    .nullish(),
});

/** Picks the reply models' per-million prices out of OpenRouter's model list. */
export function parseReplyModelPrices(body: unknown): ReplyModelPrices {
  const list = modelListSchema.parse(body);
  const prices: ReplyModelPrices = {};
  for (const { id } of REPLY_MODELS) {
    const pricing = list.data?.find((item) => item.id === id)?.pricing;
    // Number(null) is 0, so a missing price must be skipped, not read as free.
    if (pricing?.prompt == null || pricing.completion == null) {
      continue;
    }
    const input = Number(pricing.prompt);
    const output = Number(pricing.completion);
    if (Number.isFinite(input) && Number.isFinite(output)) {
      prices[id] = { inputPerMillion: input * 1_000_000, outputPerMillion: output * 1_000_000 };
    }
  }
  return prices;
}

/** Asks OpenRouter what each reply model costs per million tokens. */
export async function fetchReplyModelPrices(signal?: AbortSignal): Promise<ReplyModelPrices> {
  const response = await fetch(MODELS_URL, { signal });
  if (!response.ok) {
    throw new Error(`OpenRouter returned ${response.status} for the model list.`);
  }
  return parseReplyModelPrices(await response.json());
}

/** The figure every app shows on a model's line: "$1 · $5" (input, then output). */
export function replyModelPriceValue(price: ReplyModelPrice): string {
  return `${formatPrice(price.inputPerMillion)} · ${formatPrice(price.outputPerMillion)}`;
}

/** The one caption above the price column. */
export const REPLY_MODEL_PRICE_LABEL = 'in · out /1M';
