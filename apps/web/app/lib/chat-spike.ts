import type {
  ChatModelAdapter,
  TextMessagePart,
  ThreadMessage,
  ToolCallMessagePart,
} from '@assistant-ui/react';
import {
  ChatClient,
  type GenerationClientInputEvent,
  type GenerationClientState,
} from '@hominem/chat/client';
import { z } from 'zod';

type SpeechCallbacks = {
  isVoiceTurn: () => boolean;
  onTurnStart?: (voiceTurn: boolean) => void;
  onCancel: () => void;
  onEvent: (event: GenerationClientInputEvent, chatId: string | undefined) => void;
};

export type PendingToolConfirmation = {
  messageId: string;
  toolCallId: string;
  toolName: string;
  args: ToolCallMessagePart['args'];
  argsText: string;
  preview?: Record<string, unknown> | null;
};

export type PendingToolApproval = Omit<PendingToolConfirmation, 'messageId'> & {
  messageId?: string;
  respond: (approved: boolean) => void;
};

function toolArguments(text: string): ToolCallMessagePart['args'] {
  try {
    return z.record(z.string(), z.json()).parse(JSON.parse(text));
  } catch {
    return {};
  }
}

const clientErrorSchema = z.object({
  code: z.enum(['CHAT_USAGE_LIMIT', 'UNSUPPORTED_CAPABILITY']),
  error: z.string(),
});

const uploadedFileMetadataSchema = z.object({
  hominem: z.object({ fileId: z.uuid() }),
});

function uploadedFileIds(message: ThreadMessage | undefined): string[] {
  if (!message || message.role !== 'user') return [];
  const fileIds = new Set<string>();
  for (const attachment of message.attachments) {
    for (const part of attachment.content) {
      if (part.type !== 'file') continue;
      const parsed = uploadedFileMetadataSchema.safeParse(part.providerMetadata);
      if (parsed.success) fileIds.add(parsed.data.hominem.fileId);
    }
  }
  return [...fileIds];
}

function createChatClient(baseUrl: string): ChatClient {
  return new ChatClient({
    baseUrl,
    transport: {
      request: ({ url, init, signal }) => fetch(url, { ...init, signal, credentials: 'include' }),
      stream: async ({ url, init, signal, onChunk }) => {
        const response = await fetch(url, { ...init, signal, credentials: 'include' });
        if (!response.ok) {
          const body: unknown = await response.json().catch(() => null);
          const parsed = clientErrorSchema.safeParse(body);
          return {
            ok: false,
            status: response.status,
            ...(parsed.success ? { errorMessage: parsed.data.error } : {}),
          };
        }
        if (!response.body) return { ok: false, status: response.status };
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          onChunk(decoder.decode(value, { stream: true }));
        }
        onChunk(decoder.decode());
        return { ok: true, status: response.status };
      },
    },
  });
}

export async function respondToToolConfirmation(input: {
  baseUrl: string;
  chatId: string;
  confirmation: PendingToolConfirmation;
  approved: boolean;
}): Promise<void> {
  const controller = createChatClient(input.baseUrl).respondToToolCall({
    chatId: input.chatId,
    messageId: input.confirmation.messageId,
    toolCallId: input.confirmation.toolCallId,
    body: { approved: input.approved },
  });
  const state = await controller.done;
  if (state.phase === 'failed') {
    throw new Error(state.error ?? 'The tool confirmation failed.');
  }
}

export function createChatAdapter(
  baseUrl: string,
  initialChatId?: string,
  onAccepted?: (chatId: string) => void,
  speech?: SpeechCallbacks,
  onRunChange?: (running: boolean) => void,
  onApproval?: (approval: PendingToolApproval | null) => void,
): ChatModelAdapter {
  let chatId = initialChatId;
  const client = createChatClient(baseUrl);

  return {
    async *run({ messages, abortSignal }) {
      const last = messages.at(-1);
      const message =
        last?.content
          .filter((part) => part.type === 'text')
          .map((part) => part.text)
          .join('\n')
          .trim() ?? '';
      const fileIds = uploadedFileIds(last);
      if (!message && fileIds.length === 0) throw new Error('A message or image is required.');
      onRunChange?.(true);
      const isVoiceTurn = speech?.isVoiceTurn() ?? false;
      speech?.onTurnStart?.(isVoiceTurn);
      const responseModality = isVoiceTurn ? 'audio' : 'text';
      const files = fileIds.length > 0 ? { fileIds } : {};
      const tools = new Map<string, ToolCallMessagePart>();
      // Only the newest is kept: each update carries the whole reply so far, so rendering the ones
      // that queued up behind a slow render would be wasted work.
      let pending: { state: GenerationClientState; tools: ToolCallMessagePart[] } | undefined;
      let wake: (() => void) | undefined;
      let finished = false;
      let failure: unknown;
      let unsubscribe = () => {};
      type Confirmation = {
        toolCallId: string;
        messageId?: string;
        toolName: string;
        argsText: string;
        args: ToolCallMessagePart['args'];
        preview?: Record<string, unknown> | null;
      };
      const pendingConfirmations: Confirmation[] = [];
      let finishApproval: ((approved: boolean) => void) | null = null;
      const notify = () => {
        wake?.();
        wake = undefined;
      };
      type GenerationController = ReturnType<ChatClient['send']>;
      let activeController: GenerationController | undefined;
      const attach = (controller: GenerationController) => {
        unsubscribe();
        activeController = controller;
        finished = false;
        failure = undefined;
        unsubscribe = controller.subscribe((state, event) => {
          if (!('event' in event) && event.payload.type === 'generation.accepted') {
            chatId = event.payload.chatId;
            onAccepted?.(chatId);
          }
          if (responseModality === 'audio') speech?.onEvent(event, chatId);
          if (!('event' in event)) {
            const payload = event.payload;
            if (payload.type === 'confirmation.required') {
              const call = payload.call;
              const next: Confirmation = {
                toolCallId: call.id,
                messageId: call.messageId,
                toolName: call.name,
                argsText: call.arguments,
                args: toolArguments(call.arguments),
                preview: call.preview ?? null,
              };
              const existing = pendingConfirmations.find(
                (confirmation) => confirmation.toolCallId === call.id,
              );
              if (existing) {
                if (next.messageId) existing.messageId = next.messageId;
                if (next.preview) existing.preview = next.preview;
              } else {
                pendingConfirmations.push(next);
              }
            }
            if (payload.type === 'tool.requested' || payload.type === 'confirmation.required') {
              const call = payload.call;
              if (!tools.has(call.id)) {
                tools.set(call.id, {
                  type: 'tool-call',
                  toolCallId: call.id,
                  toolName: call.name,
                  args: toolArguments(call.arguments),
                  argsText: call.arguments,
                  providerExecuted: true,
                });
              }
            } else if (payload.type === 'tool.completed' || payload.type === 'tool.failed') {
              const prior = tools.get(payload.result.callId);
              if (prior) {
                tools.set(payload.result.callId, {
                  ...prior,
                  result: payload.result.content,
                  isError: payload.type === 'tool.failed' || payload.result.error,
                });
              }
            }
          }
          pending = { state, tools: [...tools.values()] };
          notify();
        });
        void controller.done.then(
          () => {
            finished = true;
            notify();
          },
          (error: unknown) => {
            failure = error;
            finished = true;
            notify();
          },
        );
      };
      const generation = chatId
        ? client.send({ chatId, message, ...files, responseModality })
        : client.start({
            title: message.slice(0, 120) || 'Image chat',
            message,
            ...files,
            responseModality,
          });
      attach(generation);
      const cancel = () => {
        speech?.onCancel();
        if (chatId && activeController) {
          void client
            .cancel({ chatId, generationId: activeController.state.generationId })
            .catch(() => undefined);
        }
        finishApproval?.(false);
        activeController?.cancel();
      };
      abortSignal.addEventListener('abort', cancel, { once: true });
      let lastState: GenerationClientState | undefined;
      try {
        while (true) {
          if (pending) {
            const update = pending;
            pending = undefined;
            const { state } = update;
            lastState = state;
            if (update.tools.length || state.text) {
              yield {
                content: [
                  ...update.tools,
                  ...(state.text
                    ? [{ type: 'text', text: state.text } satisfies TextMessagePart]
                    : []),
                ],
              };
            }
            if (state.phase === 'failed') throw new Error(state.error ?? 'The response failed.');
            continue;
          }
          if (!finished) {
            await new Promise<void>((resolve) => {
              wake = resolve;
            });
            continue;
          }
          if (lastState?.phase === 'awaiting_confirmation') {
            const confirmation = pendingConfirmations.pop();
            if (confirmation) {
              const approved = await new Promise<boolean>((resolve) => {
                let settled = false;
                const finish = (value: boolean) => {
                  if (settled) return;
                  settled = true;
                  abortSignal.removeEventListener('abort', onAbort);
                  finishApproval = null;
                  resolve(value);
                };
                const onAbort = () => finish(false);
                abortSignal.addEventListener('abort', onAbort, { once: true });
                finishApproval = finish;
                onApproval?.({
                  toolCallId: confirmation.toolCallId,
                  toolName: confirmation.toolName,
                  argsText: confirmation.argsText,
                  args: confirmation.args,
                  preview: confirmation.preview,
                  respond: finish,
                });
              });
              onApproval?.(null);
              if (abortSignal.aborted) return;
              if (!chatId || !confirmation.messageId) {
                throw new Error('Tool confirmation is unavailable.');
              }
              pending = undefined;
              lastState = undefined;
              attach(
                client.respondToToolCall({
                  chatId,
                  messageId: confirmation.messageId,
                  toolCallId: confirmation.toolCallId,
                  body: { approved },
                  generationId: activeController?.state.generationId,
                }),
              );
              continue;
            }
          }
          break;
        }
        if (failure && !abortSignal.aborted) throw failure;
        if (!abortSignal.aborted && activeController?.state.phase !== 'committed') {
          throw new Error('The response ended before it was completed.');
        }
      } finally {
        unsubscribe();
        abortSignal.removeEventListener('abort', cancel);
        onApproval?.(null);
        onRunChange?.(false);
      }
    },
  };
}
