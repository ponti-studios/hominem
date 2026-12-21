/**
 * Starts the reply before the router has answered, on the guess that the turn needs only the
 * everyday tools. Nothing is shown from it until the engine asks for exactly the same request;
 * a turn that turns out to need anything else throws it away and asks the model as usual.
 *
 * A thrown-away reply reports no usage, so its cost is not in the user's AI usage records.
 */
import { streamChatCompletion, type ChatStreamChunk } from '@hominem/ai';
import { logger } from '@hominem/telemetry';

import { AsyncEventQueue } from './async-event-queue';
import { chatToolName } from './chat-tool-name';

type StreamChat = typeof streamChatCompletion;
type StreamRequest = Parameters<StreamChat>[0];

// An early reply nothing ever asks for (the send failed after it started) is stopped.
const UNCLAIMED_TIMEOUT_MS = 30_000;

function toolNames(tools: StreamRequest['tools']): string {
  return (tools ?? []).map(chatToolName).toSorted().join(',');
}

// Everything that changes what the model would answer. Tool choice is judged separately.
function requestKey(request: StreamRequest): string {
  return JSON.stringify([
    request.model,
    request.messages,
    request.maxTokens,
    request.reasoning,
    toolNames(request.tools),
  ]);
}

export type SpeculativeReply = {
  /** Stands in for the model call, answering from the early reply when it can. */
  streamChat: StreamChat;
  /** Stops the early reply unless the plan offers exactly the tools it was given. */
  settle: (plan: { tools: StreamRequest['tools']; requiresWebSearch?: boolean }) => void;
  discard: () => void;
};

export function startSpeculativeReply(
  request: StreamRequest,
  stream: StreamChat = streamChatCompletion,
): SpeculativeReply {
  const controller = new AbortController();
  const chunks = new AsyncEventQueue<ChatStreamChunk>();
  let state: 'waiting' | 'claimed' | 'discarded' = 'waiting';

  const discard = () => {
    if (state !== 'waiting') return;
    state = 'discarded';
    clearTimeout(unclaimed);
    controller.abort();
    logger.info('chat_speculative_reply', { outcome: 'discarded' });
  };
  const unclaimed = setTimeout(discard, UNCLAIMED_TIMEOUT_MS);
  unclaimed.unref();

  // Read eagerly: the point is that the model is already working while the router is.
  void (async () => {
    try {
      for await (const chunk of stream(request, { signal: controller.signal })) chunks.push(chunk);
      chunks.close();
    } catch (error) {
      chunks.fail(error);
    }
  })();

  // Reads until the early reply can stand in, returning what it read, or null if the model has to
  // be asked again because a tool call is required and it made none. A failure is left in place:
  // it was this turn's own request, so the engine's retry rules apply to it.
  const readAhead = async (
    iterator: AsyncIterator<ChatStreamChunk>,
    needsToolCall: boolean,
  ): Promise<ChatStreamChunk[] | null> => {
    const held: ChatStreamChunk[] = [];
    if (!needsToolCall) return held;
    while (true) {
      const step = await iterator.next();
      if (step.done) return null;
      held.push(step.value);
      const choice = step.value.choices?.[0];
      if (step.value.error || choice?.delta?.toolCalls?.length) return held;
      if (choice?.delta?.content || choice?.finishReason != null) return null;
    }
  };

  const streamChat: StreamChat = async function* (next, options) {
    if (state === 'waiting' && requestKey(next) === requestKey(request)) {
      state = 'claimed';
      clearTimeout(unclaimed);
      options?.signal?.addEventListener('abort', () => controller.abort(), { once: true });
      const iterator = chunks[Symbol.asyncIterator]();
      const held = await readAhead(iterator, next.toolChoice === 'required');
      if (held) {
        logger.info('chat_speculative_reply', { outcome: 'kept' });
        yield* held;
        for (let step = await iterator.next(); !step.done; step = await iterator.next()) {
          yield step.value;
        }
        return;
      }
      controller.abort();
      logger.info('chat_speculative_reply', { outcome: 'discarded' });
    } else {
      discard();
    }
    yield* stream(next, options);
  };

  return {
    streamChat,
    settle: (plan) => {
      if (plan.requiresWebSearch || toolNames(plan.tools) !== toolNames(request.tools)) discard();
    },
    discard,
  };
}
