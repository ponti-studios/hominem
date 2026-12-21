import type { ChatMessages } from '@hominem/ai';
import type {
  ChatMessageSnapshot,
  GenerationHistoryEventPayload,
  GenerationToolCall,
  ToolResult,
} from '@hominem/chat';

/**
 * Rebuilds what the model saw from the generation event log, which already holds every tool call
 * and its result. Nothing else stores the exchange, so a later turn and a turn resumed after an
 * approval read the same record.
 */

// Lookups from earlier turns share this budget, newest first, so a long chat full of large
// results cannot crowd out the conversation. A turn being resumed is never shortened.
const MAX_RESULT_CHARS = 6_000;
const MAX_HISTORY_RESULT_CHARS = 24_000;
const SHORTENED = '… [shortened: call the tool again for the rest]';

export type ToolExchange = {
  call: Pick<GenerationToolCall, 'id' | 'name' | 'arguments'>;
  result: ToolResult;
  // The user was asked about this call, so its outcome matters even if it failed or was refused.
  neededApproval: boolean;
};

/** The calls that finished, in the order they did. */
export function toToolExchanges(events: readonly GenerationHistoryEventPayload[]): ToolExchange[] {
  const calls = new Map<string, GenerationToolCall>();
  const askedFor = new Set<string>();
  const exchanges: ToolExchange[] = [];
  for (const event of events) {
    if (event.type === 'tool.requested') calls.set(event.call.id, event.call);
    if (event.type === 'confirmation.required') {
      calls.set(event.call.id, event.call);
      askedFor.add(event.call.id);
    }
    if (event.type === 'tool.completed' || event.type === 'tool.failed') {
      const call = calls.get(event.result.callId);
      if (!call) continue;
      exchanges.push({
        call: { id: call.id, name: call.name, arguments: call.arguments },
        result: event.result,
        neededApproval: askedFor.has(call.id),
      });
    }
  }
  return exchanges;
}

export function toolExchangeMessages(exchanges: readonly ToolExchange[]): ChatMessages[] {
  return exchanges.flatMap(({ call, result }): ChatMessages[] => [
    {
      role: 'assistant',
      content: null,
      toolCalls: [
        { id: call.id, type: 'function', function: { name: call.name, arguments: call.arguments } },
      ],
    },
    { role: 'tool', toolCallId: call.id, content: result.content },
  ]);
}

/** Earlier turns as the model should see them: each reply preceded by the lookups behind it. */
export function toModelHistory(
  history: readonly ChatMessageSnapshot[],
  eventsByMessageId: ReadonlyMap<string, readonly GenerationHistoryEventPayload[]>,
): ChatMessages[] {
  let remaining = MAX_HISTORY_RESULT_CHARS;
  const turns = history.toReversed().map((entry): ChatMessages[] => {
    const message: ChatMessages = {
      role: entry.role === 'assistant' ? 'assistant' : 'user',
      content: entry.content,
    };
    const exchanges = toToolExchanges(eventsByMessageId.get(entry.id) ?? [])
      // Calls the model got wrong and moved on from only add noise.
      .filter((exchange) => !exchange.result.error || exchange.neededApproval)
      .toReversed()
      .flatMap((exchange): ToolExchange[] => {
        const { content } = exchange.result;
        const shortened =
          content.length > MAX_RESULT_CHARS
            ? `${content.slice(0, MAX_RESULT_CHARS)}${SHORTENED}`
            : content;
        if (shortened.length > remaining) {
          // Older results stay out too, so what is kept is always the most recent.
          remaining = 0;
          return [];
        }
        remaining -= shortened.length;
        return [{ ...exchange, result: { ...exchange.result, content: shortened } }];
      })
      .toReversed();
    return [...toolExchangeMessages(exchanges), message];
  });
  return turns.toReversed().flat();
}
