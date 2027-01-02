import type { ChatMessageSnapshot, ChatMessageToolCallRecord } from './generation-schemas';

export type { ChatMessageFileRecord, ChatMessageToolCallRecord } from './generation-schemas';

export interface ChatMessageItem {
  id: string;
  renderKey?: string;
  role: Exclude<ChatMessageSnapshot['role'], 'tool'>;
  message: string;
  createdAt: string;
  chatId: string;
  reasoning?: string | null;
  toolCalls: ChatMessageToolCallRecord[] | null;
  /** Cards to draw under the reply, as the server sent them; `BlockView` validates each. */
  blocks?: unknown[];
  isStreaming?: boolean;
  audio?: { url: string; mimeType: string } | null;
  images?: { id: string; url: string }[];
  /** Attachments that are neither pictures nor audio. */
  files?: { id: string; name: string; url: string }[];
  failed?: boolean;
  error?: string | null;
}

export type MarkdownComponent = import('react').ComponentType<{
  children: import('react').ReactNode;
  style?: object;
}>;
