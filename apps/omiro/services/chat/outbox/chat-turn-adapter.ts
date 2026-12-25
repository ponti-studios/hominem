import type { GenerationClientInputEvent, GenerationClientState } from '@hominem/chat/client';
import type { QueryClient } from '@tanstack/react-query';

import { getChatReplyPrefs } from '~/hooks/use-chat-reply-prefs';
import { getChatResponseLength } from '~/hooks/use-chat-response-length';
import { invalidateInboxQueries } from '~/services/inbox/inbox-refresh';
import { chatKeys } from '~/services/notes/query-keys';

import { handleChatGenerationEvent, invalidateChatQueries } from '../chat-cache';
import type { ChatGenerationState } from '../chat-generation';
import { normalizeChatTitle } from '../chat-title';

export type ChatTurnTarget = { kind: 'chat'; chatId: string } | { kind: 'new-chat' };

interface ChatTurnRequest {
  /** False where nothing can answer a location request, such as a turn from the watch. */
  canShareLocation?: false;
  target: ChatTurnTarget;
  generationId: string;
  message: string;
  title?: string;
  fileIds?: readonly string[];
  responseModality?: 'text' | 'audio';
}

export interface ChatTurnAcceptance {
  chatId: string;
  generationId: string;
}

export type ChatTurnReconcileResult =
  | { status: 'accepted'; acceptance: ChatTurnAcceptance }
  | { status: 'not_accepted' }
  | { status: 'unknown' };

export interface ChatTurnAdapter {
  submit(input: ChatTurnRequest, signal?: AbortSignal): Promise<ChatTurnAcceptance>;
  reconcile(input: ChatTurnRequest): Promise<ChatTurnReconcileResult>;
}

interface ChatTurnPreferences {
  responseLength: ReturnType<typeof getChatResponseLength>;
  replyStyle: ReturnType<typeof getChatReplyPrefs>['replyStyle'];
  replyModel: string;
  canShareLocation?: boolean;
}

export interface ChatTurnController {
  readonly done: Promise<unknown>;
  subscribe(
    listener: (state: GenerationClientState, event: GenerationClientInputEvent) => void,
  ): () => void;
  cancel(): void;
}

export interface ChatTurnStartInput {
  generationId: string;
  title: string;
  message: string;
  fileIds?: readonly string[];
  responseLength?: ChatTurnPreferences['responseLength'];
  replyStyle?: ChatTurnPreferences['replyStyle'];
  replyModel?: string;
  responseModality?: 'text' | 'audio';
  canShareLocation?: boolean;
}

export interface ChatTurnSendInput {
  chatId: string;
  generationId: string;
  message: string;
  fileIds?: readonly string[];
  responseLength?: ChatTurnPreferences['responseLength'];
  replyStyle?: ChatTurnPreferences['replyStyle'];
  replyModel?: string;
  responseModality?: 'text' | 'audio';
  canShareLocation?: boolean;
}

export interface ChatTurnClient {
  start(input: ChatTurnStartInput): ChatTurnController;
  send(input: ChatTurnSendInput): ChatTurnController;
  getGeneration(input: { chatId: string; generationId: string }): Promise<{ status?: string }>;
}

export interface ChatTurnAdapterOptions {
  client: ChatTurnClient;
  queryClient: QueryClient;
  getPreferences?: () => ChatTurnPreferences;
  onAccepted?: (input: { target: ChatTurnTarget; acceptance: ChatTurnAcceptance }) => void;
}

function defaultPreferences(): ChatTurnPreferences {
  return {
    responseLength: getChatResponseLength(),
    ...getChatReplyPrefs(),
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function errorStatus(error: unknown): number | null {
  if (typeof error !== 'object' || error === null) {
    return null;
  }
  const status = Reflect.get(error, 'status');
  return typeof status === 'number' ? status : null;
}

function abortError(): Error {
  const error = new Error('Aborted');
  error.name = 'AbortError';
  return error;
}

function eventErrorMessage(event: GenerationClientInputEvent): string | null {
  if ('event' in event) {
    return event.event.message;
  }
  if (event.type === 'generation.failed') {
    return event.payload.message;
  }
  if (event.type === 'generation.cancelled') {
    return 'Generation cancelled.';
  }
  return null;
}

export function createChatTurnAdapter(options: ChatTurnAdapterOptions): ChatTurnAdapter {
  const { client, queryClient, onAccepted } = options;
  const getPreferences = options.getPreferences ?? defaultPreferences;

  const hydrateNewChat = (
    event: Extract<GenerationClientInputEvent, { type: 'generation.accepted' }>,
  ) => {
    queryClient.setQueryData(chatKeys.activeChat(event.payload.chatId), event.payload.chat);
    void Promise.all([
      invalidateInboxQueries(queryClient),
      invalidateChatQueries(queryClient, event.payload.chatId),
    ]);
  };

  const submit = (input: ChatTurnRequest, signal?: AbortSignal): Promise<ChatTurnAcceptance> => {
    const preferences = getPreferences();
    const responseModality = input.responseModality
      ? { responseModality: input.responseModality }
      : {};
    const fileIds = input.fileIds ? { fileIds: input.fileIds } : {};
    const noLocation = input.canShareLocation === false ? { canShareLocation: false } : {};
    const controller =
      input.target.kind === 'chat'
        ? client.send({
            chatId: input.target.chatId,
            generationId: input.generationId,
            message: input.message,
            ...fileIds,
            ...responseModality,
            ...preferences,
            ...noLocation,
          })
        : client.start({
            generationId: input.generationId,
            title: input.title ?? normalizeChatTitle(input.message),
            message: input.message,
            ...fileIds,
            ...responseModality,
            ...preferences,
            ...noLocation,
          });

    return new Promise<ChatTurnAcceptance>((resolve, reject) => {
      let accepted = false;
      let chatId: string | null = input.target.kind === 'chat' ? input.target.chatId : null;
      let settled = false;

      const generation = (): ChatGenerationState => ({
        id: input.generationId,
        chatId: chatId ?? '',
        stage: 'preparing',
        lastDurableSequence: 0,
      });

      const onAbort = () => {
        if (accepted || settled) {
          return;
        }
        settled = true;
        unsubscribe();
        controller.cancel();
        reject(abortError());
      };

      const unsubscribe = controller.subscribe((_state, event) => {
        if ('payload' in event && event.type === 'generation.accepted') {
          const acceptedChatId = event.payload.chatId;
          chatId = acceptedChatId;
          if (input.target.kind === 'new-chat') {
            hydrateNewChat(event);
          }
          if (!accepted) {
            accepted = true;
            settled = true;
            signal?.removeEventListener('abort', onAbort);
            const acceptance = { chatId: acceptedChatId, generationId: event.generationId };
            void Promise.all([
              invalidateInboxQueries(queryClient),
              invalidateChatQueries(queryClient, acceptedChatId),
            ]);
            onAccepted?.({ target: input.target, acceptance });
            resolve(acceptance);
          }
        }

        if (chatId) {
          handleChatGenerationEvent({
            queryClient,
            chatId,
            generation: generation(),
            event,
          });
        }

        const error = eventErrorMessage(event);
        if (!accepted && error && !settled) {
          settled = true;
          signal?.removeEventListener('abort', onAbort);
          unsubscribe();
          reject(new Error(error));
        }
      });

      if (signal) {
        if (signal.aborted) {
          onAbort();
          return;
        }
        signal.addEventListener('abort', onAbort, { once: true });
      }

      void controller.done.then(
        () => {
          unsubscribe();
          if (!accepted && !settled) {
            settled = true;
            signal?.removeEventListener('abort', onAbort);
            reject(new Error('Generation ended before the turn was accepted.'));
          }
        },
        (error: unknown) => {
          unsubscribe();
          if (!accepted && !settled) {
            settled = true;
            signal?.removeEventListener('abort', onAbort);
            reject(error instanceof Error ? error : new Error(errorMessage(error)));
          }
        },
      );
    });
  };

  return {
    submit,
    async reconcile(input) {
      if (input.target.kind === 'chat') {
        try {
          await client.getGeneration({
            chatId: input.target.chatId,
            generationId: input.generationId,
          });
          return {
            status: 'accepted',
            acceptance: {
              chatId: input.target.chatId,
              generationId: input.generationId,
            },
          };
        } catch (error) {
          return errorStatus(error) === 404 ? { status: 'not_accepted' } : { status: 'unknown' };
        }
      }

      try {
        const acceptance = await submit(input);
        return { status: 'accepted', acceptance };
      } catch (error) {
        return errorStatus(error) === 404 ? { status: 'not_accepted' } : { status: 'unknown' };
      }
    },
  };
}
