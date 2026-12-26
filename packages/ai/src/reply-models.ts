export type ReplyModel = { id: string; name: string; note: string };

export const REPLY_MODELS: readonly ReplyModel[] = [
  {
    id: 'anthropic/claude-haiku-5.5',
    name: 'Claude Haiku 5.5',
    note: 'Anthropic · the default, quickest to start',
  },
  { id: 'openai/gpt-6-luna', name: 'GPT-6 Luna', note: 'OpenAI' },
  {
    id: 'deepseek/deepseek-v4.1-flash-1214',
    name: 'DeepSeek V4.1 Flash',
    note: 'DeepSeek · cheapest, offers new angles',
  },
  { id: 'meta/muse-glimmer-1.5', name: 'Muse Glimmer 1.5', note: 'Meta · thinks briefly' },
  { id: 'z-ai/glm-5.3-flash', name: 'GLM 5.3 Flash', note: 'Z.ai' },
];

export const DEFAULT_REPLY_MODEL = REPLY_MODELS[0].id;

// Installed apps and saved preferences still hold these.
const REPLACED_REPLY_MODELS: Partial<Record<string, string>> = {
  'deepseek/deepseek-v4.1-flash': 'deepseek/deepseek-v4.1-flash-1214',
  'meta/muse-glimmer-30b': 'meta/muse-glimmer-1.5',
  'z-ai/glm-4.7-flash': 'z-ai/glm-5.3-flash',
};

export const currentReplyModelId = (id: string): string => REPLACED_REPLY_MODELS[id] ?? id;

export const isReplyModelId = (id: string): boolean =>
  REPLY_MODELS.some((model) => model.id === id);

export const replyModelName = (id: string): string =>
  REPLY_MODELS.find((model) => model.id === id)?.name ?? id.split('/').pop() ?? id;

export type ReplyModelPrice = { inputPerMillion: number; outputPerMillion: number };

export function formatPrice(usdPerMillion: number): string {
  if (usdPerMillion < 1) return `$${usdPerMillion.toFixed(2)}`;
  return `$${usdPerMillion.toFixed(usdPerMillion % 1 === 0 ? 0 : 2)}`;
}
