import * as z from 'zod';

import { formatPrice, REPLY_MODELS, type ReplyModelPrice } from './reply-models';

export type ReplyModelPrices = Record<string, ReplyModelPrice>;

const MODELS_URL = 'https://openrouter.ai/api/v1/models';

const finite = z.number().refine(Number.isFinite);

export const replyModelPricesSchema = z.record(
  z.string(),
  z.object({ inputPerMillion: finite, outputPerMillion: finite }),
);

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

export function parseReplyModelPrices(body: unknown): ReplyModelPrices {
  const list = modelListSchema.parse(body);
  const prices: ReplyModelPrices = {};
  for (const { id } of REPLY_MODELS) {
    const pricing = list.data?.find((item) => item.id === id)?.pricing;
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

export async function fetchReplyModelPrices(signal?: AbortSignal): Promise<ReplyModelPrices> {
  const response = await fetch(MODELS_URL, { signal });
  if (!response.ok) {
    throw new Error(`OpenRouter returned ${response.status} for the model list.`);
  }
  return parseReplyModelPrices(await response.json());
}

export function replyModelPriceValue(price: ReplyModelPrice): string {
  return `${formatPrice(price.inputPerMillion)} · ${formatPrice(price.outputPerMillion)}`;
}

export const REPLY_MODEL_PRICE_LABEL = 'in · out /1M';
