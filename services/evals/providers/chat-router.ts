import type { ApiProvider, CallApiContextParams, ProviderResponse } from 'promptfoo';
import { z } from 'zod';

import { getModelCapabilityProfile } from '../../../packages/ai/src/model-capabilities';
import {
  capabilityPlanSchema,
  keywordRoute,
  ROUTING_REQUEST,
  routingMessages,
} from '../../api/src/mcp/chat-routing';

const chatBodySchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullish() }) })).min(1),
  usage: z
    .object({
      prompt_tokens: z.number().default(0),
      completion_tokens: z.number().default(0),
      total_tokens: z.number().default(0),
      cost: z.number().default(0),
    })
    .prefault({}),
});

/**
 * Runs one routing decision, either with the production router request against a model or with
 * the production keyword fallback. The output is the route as JSON; latency is the call itself.
 */
export default class ChatRouterProvider implements ApiProvider {
  private readonly router: string;

  constructor(options: { config?: { router?: string } } = {}) {
    this.router = options.config?.router ?? 'keywords';
  }

  id(): string {
    return `chat-router:${this.router}`;
  }

  async callApi(_prompt: string, context?: CallApiContextParams): Promise<ProviderResponse> {
    const input = String(context?.vars.input ?? '');
    if (this.router === 'keywords') return { output: JSON.stringify(keywordRoute(input)), cost: 0 };

    const apiKey = process.env.OPENROUTER_API_KEY;
    if (!apiKey) return { error: 'OPENROUTER_API_KEY is required for the model router' };
    const { reasoning } = getModelCapabilityProfile(this.router);
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: this.router,
        messages: routingMessages([
          ...(context?.vars.previousUser
            ? [
                { role: 'user', content: String(context.vars.previousUser) },
                { role: 'assistant', content: String(context.vars.previousReply) },
              ]
            : []),
          { role: 'user', content: input },
        ]),
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: ROUTING_REQUEST.schemaName,
            schema: z.toJSONSchema(capabilityPlanSchema, { target: 'draft-07' }),
          },
        },
        temperature: ROUTING_REQUEST.temperature,
        max_completion_tokens: ROUTING_REQUEST.maxCompletionTokens,
        ...(reasoning ? { reasoning } : {}),
        usage: { include: true },
      }),
    });
    if (!response.ok) {
      return { error: `OpenRouter request failed (${response.status}): ${await response.text()}` };
    }
    const { choices, usage } = chatBodySchema.parse(await response.json());
    return {
      output: choices[0]?.message.content ?? '',
      tokenUsage: {
        prompt: usage.prompt_tokens,
        completion: usage.completion_tokens,
        total: usage.total_tokens,
      },
      cost: usage.cost,
    };
  }
}
