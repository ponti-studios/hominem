import type { AssistantMessage, Message, ToolCall } from '@ag-ui/core';
import type { ChatMessageItem } from '@hominem/chat';

// Port of the chat transcript onto AG-UI message shapes. Pure functions only:
// nothing here reads the query cache or the live-turn store yet.

type UserContent = Extract<Message, { role: 'user' }>['content'];

function toToolCall(call: NonNullable<ChatMessageItem['toolCalls']>[number]): ToolCall {
  return {
    id: call.toolCallId,
    type: 'function',
    function: { name: call.toolName, arguments: JSON.stringify(call.args) },
  };
}

function toUserContent(item: ChatMessageItem): UserContent {
  const images = item.images ?? [];
  if (images.length === 0 && !item.audio) {
    return item.message;
  }
  const parts: Exclude<UserContent, string> = [];
  if (item.message) {
    parts.push({ type: 'text', text: item.message });
  }
  for (const image of images) {
    parts.push({ type: 'image', source: { type: 'url', value: image.url } });
  }
  if (item.audio) {
    parts.push({
      type: 'audio',
      source: { type: 'url', value: item.audio.url, mimeType: item.audio.mimeType },
    });
  }
  return parts;
}

// One persisted row can become up to two AG-UI messages: reasoning is its own
// message in AG-UI, so it goes out ahead of the assistant message it came from.
export function toAgUiMessages(items: readonly ChatMessageItem[]): Message[] {
  const messages: Message[] = [];
  for (const item of items) {
    // The live overlay rows are not transcript yet; the persisted copy replaces them.
    if (item.isStreaming) {
      continue;
    }
    if (item.role === 'user') {
      messages.push({ id: item.id, role: 'user', content: toUserContent(item) });
      continue;
    }
    if (item.role === 'system') {
      messages.push({ id: item.id, role: 'system', content: item.message });
      continue;
    }
    if (item.reasoning) {
      messages.push({
        id: `${item.id}:reasoning`,
        role: 'reasoning',
        content: item.reasoning,
      });
    }
    const toolCalls = item.toolCalls?.map(toToolCall);
    const assistant: AssistantMessage = {
      id: item.id,
      role: 'assistant',
      ...(item.message ? { content: item.message } : {}),
      ...(toolCalls && toolCalls.length > 0 ? { toolCalls } : {}),
    };
    messages.push(assistant);
  }
  return messages;
}

// Appends one streamed text delta to an assistant message, the way a
// TEXT_MESSAGE_CONTENT event does. Returns a new object; the input is not mutated.
export function appendTextDelta(message: AssistantMessage, delta: string): AssistantMessage {
  return { ...message, content: (message.content ?? '') + delta };
}

export function startAssistantMessage(id: string): AssistantMessage {
  return { id, role: 'assistant', content: '' };
}
