import {
  AuiIf,
  AssistantRuntimeProvider,
  ComposerPrimitive,
  MessagePrimitive,
  ErrorPrimitive,
  MessagePartPrimitive,
  ThreadPrimitive,
  useLocalRuntime,
  type ThreadMessageLike,
  type ToolCallMessagePartProps,
} from '@assistant-ui/react';
import { MarkdownTextPrimitive } from '@assistant-ui/react-markdown';
import {
  chatMessageFilesSchema,
  chatMessageToolCallsSchema,
  toolResultSchema,
} from '@hominem/chat';
import { ArrowUp, Menu, Plus, Square } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouteLoaderData } from 'react-router';
import rehypeHighlight from 'rehype-highlight';
import remarkGfm from 'remark-gfm';
import { z } from 'zod';

import { ToolCall } from '~/components/assistant-ui/elements/tool-call';
import { ChatConversationLoading, ChatLoadError, ChatStateArt } from '~/components/chat/chat-state';
import { CodeHeader } from '~/components/chat/code-header';
import { useSpokenReply } from '~/components/chat/spoken-reply';
import { useSpeechInput } from '~/components/chat/use-speech-input';
import { VoiceDock, VoiceListeningPanel, VoiceMicButton } from '~/components/chat/voice-ui';
import { createChatAdapter } from '~/lib/chat-spike';
import type { loader as rootLoader } from '~/root';

const markdownPlugins = [remarkGfm];
const htmlPlugins = [rehypeHighlight];
const markdownComponents = { CodeHeader };

function ToolCallView({ toolName, argsText, result, status, isError }: ToolCallMessagePartProps) {
  const [open, setOpen] = useState(false);
  const running = status.type === 'running';
  const failed = isError === true || status.type === 'incomplete';
  return (
    <ToolCall
      label={
        isError ? 'Tool failed' : status.type === 'incomplete' ? 'Tool interrupted' : 'Used tool'
      }
      activeLabel="Running tool"
      query={toolName}
      request={argsText}
      result={
        typeof result === 'string' ? result : result === undefined ? '' : JSON.stringify(result)
      }
      running={running}
      failed={failed}
      open={open}
      onOpenChange={setOpen}
    />
  );
}

const historyPageSchema = z.object({
  items: z.array(z.object({ id: z.string(), title: z.string() })),
  nextCursor: z.string().nullable(),
});
const messagesSchema = z.array(
  z.object({
    id: z.string(),
    role: z.enum(['user', 'assistant', 'system', 'tool']),
    content: z.string(),
    files: chatMessageFilesSchema.optional(),
    toolCalls: chatMessageToolCallsSchema.optional(),
    toolResults: z.array(toolResultSchema).optional(),
  }),
);

async function readJson(url: string): Promise<unknown> {
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return response.json();
}

export default function ChatSpike() {
  const root = useRouteLoaderData<typeof rootLoader>('root');
  const baseUrl = root?.apiBaseUrl ?? '';
  const [selected, setSelected] = useState<string>();
  const [createdId, setCreatedId] = useState<string>();
  const [revision, setRevision] = useState(0);
  const [list, setList] = useState<z.infer<typeof historyPageSchema>['items']>([]);
  const [listError, setListError] = useState(false);
  const [loadingList, setLoadingList] = useState(true);
  const [open, setOpen] = useState(false);
  const [newKey, setNewKey] = useState(0);
  const onAccepted = useCallback((id: string) => {
    setCreatedId(id);
    setRevision((value) => value + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoadingList(true);
      setListError(false);
      try {
        const items: z.infer<typeof historyPageSchema>['items'] = [];
        let cursor: string | null = null;
        do {
          const query = new URLSearchParams({ limit: '100' });
          if (cursor) query.set('cursor', cursor);
          const page = historyPageSchema.parse(await readJson(`${baseUrl}/api/chats?${query}`));
          items.push(...page.items);
          cursor = page.nextCursor;
        } while (cursor);
        if (!cancelled) setList(items);
      } catch {
        if (!cancelled) setListError(true);
      } finally {
        if (!cancelled) setLoadingList(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [baseUrl, revision]);

  return (
    <section className="flex h-[calc(100svh-7.5rem)] w-full flex-col sm:h-[calc(100svh-8rem)]">
      <div className="relative flex min-h-0 flex-1 gap-5">
        {open && (
          <button
            type="button"
            aria-label="Close conversations"
            className="absolute inset-0 z-10 bg-background/60 md:hidden"
            onClick={() => setOpen(false)}
          />
        )}
        {open && (
          <aside
            aria-label="Conversations"
            className="absolute inset-y-0 left-0 z-20 flex w-64 flex-col border-r border-border bg-background pr-4 pt-2 shadow-lg md:static md:z-auto md:w-60 md:shrink-0 md:bg-transparent md:shadow-none"
          >
            <div className="mb-4 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Conversations</h2>
              <button
                type="button"
                onClick={() => {
                  setSelected(undefined);
                  setCreatedId(undefined);
                  setNewKey((value) => value + 1);
                  setOpen(false);
                }}
                className="flex items-center gap-1 rounded-lg px-2 py-1 text-sm hover:bg-muted"
              >
                <Plus className="size-4" /> New
              </button>
            </div>
            <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
              {loadingList && (
                <div className="chat-state-enter flex items-center gap-1 px-2 text-sm text-muted-foreground">
                  <ChatStateArt compact state="loading" />
                  Loading conversations…
                </div>
              )}
              {listError && (
                <div className="px-2 text-sm" role="alert">
                  Could not load conversations.{' '}
                  <button
                    type="button"
                    className="underline"
                    onClick={() => setRevision((value) => value + 1)}
                  >
                    Retry
                  </button>
                </div>
              )}
              {!loadingList && !listError && list.length === 0 && (
                <p className="px-2 text-sm text-muted-foreground">No conversations yet.</p>
              )}
              {list.map((chat) => (
                <button
                  key={chat.id}
                  type="button"
                  aria-current={(selected ?? createdId) === chat.id ? 'page' : undefined}
                  onClick={() => {
                    setSelected(chat.id);
                    setCreatedId(undefined);
                    setOpen(false);
                  }}
                  className={`w-full truncate rounded-lg px-3 py-2 text-left text-sm hover:bg-muted ${(selected ?? createdId) === chat.id ? 'bg-muted font-medium' : ''}`}
                >
                  {chat.title}
                </button>
              ))}
            </div>
          </aside>
        )}
        <div className="relative flex min-w-0 flex-1 flex-col">
          <button
            type="button"
            aria-label={open ? 'Hide conversations' : 'Show conversations'}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="absolute left-0 top-0 z-30 flex size-10 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          >
            <Menu className="size-5" />
          </button>
          <ChatSession
            key={selected ?? `new-${newKey}`}
            baseUrl={baseUrl}
            chatId={selected}
            onAccepted={onAccepted}
          />
        </div>
      </div>
    </section>
  );
}

function ChatSession({
  baseUrl,
  chatId,
  onAccepted,
}: {
  baseUrl: string;
  chatId?: string;
  onAccepted: (id: string) => void;
}) {
  const [messages, setMessages] = useState<ThreadMessageLike[] | undefined>(
    chatId ? undefined : [],
  );
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!chatId) return;
    let cancelled = false;
    async function load() {
      setError(false);
      try {
        let offset = 0;
        let all: z.infer<typeof messagesSchema> = [];
        while (true) {
          const page = messagesSchema.parse(
            await readJson(
              `${baseUrl}/api/chats/${encodeURIComponent(chatId!)}/messages?limit=100&offset=${offset}`,
            ),
          );
          all = [...page, ...all];
          if (page.length < 100) break;
          offset += 100;
        }
        const initial = all.flatMap<ThreadMessageLike>((message) => {
          if (message.role === 'tool' || message.role === 'system') return [];
          const files = (message.files ?? []).map((file) => {
            let url: URL | undefined;
            try {
              if (file.url) url = new URL(file.url, baseUrl || window.location.origin);
            } catch {}
            if (!url || !['https:', 'http:'].includes(url.protocol)) {
              return {
                type: 'text' as const,
                text: `Attachment unavailable: ${file.filename ?? 'file'}`,
              };
            }
            return {
              type: 'file' as const,
              data: url.href,
              sourceType: 'url' as const,
              filename:
                file.filename ??
                (file.type === 'image' ? 'Image' : file.type === 'audio' ? 'Audio' : 'File'),
              mimeType:
                file.mimeType ??
                (file.type === 'image'
                  ? 'image/unknown'
                  : file.type === 'audio'
                    ? 'audio/unknown'
                    : 'application/octet-stream'),
            };
          });
          if (message.role === 'user')
            return [
              {
                id: message.id,
                role: 'user',
                content: [
                  ...(message.content ? [{ type: 'text' as const, text: message.content }] : []),
                  ...files,
                ],
              },
            ];
          return [
            {
              id: message.id,
              role: 'assistant',
              content: [
                ...(message.toolCalls ?? []).map((call) => {
                  const result = message.toolResults?.find(
                    (item) => item.callId === call.toolCallId,
                  );
                  return {
                    ...call,
                    argsText: JSON.stringify(call.args),
                    providerExecuted: true,
                    ...(result ? { result: result.content, isError: result.error } : {}),
                  };
                }),
                ...(message.content ? [{ type: 'text' as const, text: message.content }] : []),
                ...files,
              ],
            },
          ];
        });
        if (!cancelled) setMessages(initial);
      } catch {
        if (!cancelled) setError(true);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [baseUrl, chatId, retry]);
  if (error)
    return (
      <ChatLoadError
        onRetry={() => {
          setError(false);
          setRetry((value) => value + 1);
        }}
      />
    );
  if (!messages) return <ChatConversationLoading />;
  return (
    <ChatThread
      baseUrl={baseUrl}
      chatId={chatId}
      initialMessages={messages}
      onAccepted={onAccepted}
    />
  );
}

function ChatThread({
  baseUrl,
  chatId,
  initialMessages,
  onAccepted,
}: {
  baseUrl: string;
  chatId?: string;
  initialMessages: ThreadMessageLike[];
  onAccepted: (id: string) => void;
}) {
  const voiceTurn = useRef(false);
  const [generationActive, setGenerationActive] = useState(false);
  const [voiceMode, setVoiceMode] = useState(false);
  const spoken = useSpokenReply(baseUrl);
  const speech = useMemo(
    () => ({
      isVoiceTurn: () => {
        const value = voiceTurn.current;
        voiceTurn.current = false;
        return value;
      },
      onTurnStart: (voiceTurn: boolean) => {
        spoken.stop('replaced');
        if (!voiceTurn) setVoiceMode(false);
      },
      onCancel: spoken.cancel,
      onEvent: spoken.onEvent,
    }),
    [spoken.onEvent, spoken.cancel, spoken.stop],
  );
  const adapter = useMemo(
    () => createChatAdapter(baseUrl, chatId, onAccepted, speech, setGenerationActive),
    [baseUrl, chatId, onAccepted, speech],
  );
  const runtime = useLocalRuntime(adapter, { initialMessages });
  const voice = useSpeechInput({
    getText: () => runtime.thread.composer.getState().text,
    setText: (text) => runtime.thread.composer.setText(text),
    send: () => {
      setGenerationActive(true);
      runtime.thread.composer.send();
    },
    onVoiceTurn: () => {
      voiceTurn.current = true;
    },
    onStart: spoken.stop,
    onEnd: (sent) => {
      if (!sent) setVoiceMode(false);
    },
  });
  const voiceState = voice.listening
    ? 'listening'
    : spoken.active
      ? 'speaking'
      : generationActive
        ? 'thinking'
        : 'idle';
  const showVoiceMode = voiceMode && voiceState !== 'idle';

  useEffect(() => {
    if (voiceMode && !voice.listening && !generationActive && !spoken.active) {
      setVoiceMode(false);
    }
  }, [voiceMode, voice.listening, generationActive, spoken.active]);
  const startVoice = () => {
    if (generationActive) runtime.thread.composer.cancel();
    if (voice.start()) setVoiceMode(true);
  };
  const stopVoiceResponse = () => {
    spoken.stop(generationActive ? 'cancelled' : 'stopped');
    if (generationActive) runtime.thread.composer.cancel();
  };
  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <div className="chat-state-enter flex min-w-0 flex-1 flex-col">
        <ThreadPrimitive.Root className="flex min-h-0 flex-1 flex-col">
          <ThreadPrimitive.Viewport className="flex flex-1 flex-col gap-4 overflow-y-auto pb-6 pt-12">
            <AuiIf condition={(state) => state.thread.isEmpty}>
              <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 200 200"
                  className="size-40 text-foreground sm:size-48"
                  fill="none"
                >
                  <circle cx="100" cy="100" r="70" stroke="currentColor" strokeOpacity="0.1" />
                  <circle cx="100" cy="100" r="49" stroke="currentColor" strokeOpacity="0.12" />
                  <g className="chat-empty-orbit">
                    <ellipse
                      cx="100"
                      cy="100"
                      rx="78"
                      ry="31"
                      stroke="currentColor"
                      strokeOpacity="0.35"
                    />
                    <circle cx="178" cy="100" r="4" fill="currentColor" />
                  </g>
                  <g className="chat-empty-orbit chat-empty-orbit-reverse">
                    <ellipse
                      cx="100"
                      cy="100"
                      rx="65"
                      ry="42"
                      stroke="currentColor"
                      strokeOpacity="0.2"
                    />
                    <circle cx="35" cy="100" r="3" fill="currentColor" fillOpacity="0.55" />
                  </g>
                  <path
                    d="M78 83h44a9 9 0 0 1 9 9v17a9 9 0 0 1-9 9h-16l-12 10v-10H78a9 9 0 0 1-9-9V92a9 9 0 0 1 9-9Z"
                    fill="var(--background)"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  />
                  <circle cx="86" cy="101" r="2.5" fill="currentColor" />
                  <circle cx="100" cy="101" r="2.5" fill="currentColor" />
                  <circle cx="114" cy="101" r="2.5" fill="currentColor" />
                </svg>
                <p className="text-sm text-muted-foreground">
                  Send a message to start a conversation.
                </p>
              </div>
            </AuiIf>
            <ThreadPrimitive.Messages>
              {({ message }) => (
                <MessagePrimitive.Root
                  className={
                    message.role === 'user'
                      ? 'ml-auto max-w-full rounded-xl bg-muted p-3'
                      : 'mr-auto max-w-full min-w-0 p-3'
                  }
                >
                  <span className="mb-1 block text-xs font-semibold">
                    {message.role === 'user' ? 'You' : 'Assistant'}
                  </span>
                  <MessagePrimitive.Parts>
                    {({ part }) => {
                      if (part.type === 'text') {
                        return message.role === 'assistant' ? (
                          <MarkdownTextPrimitive
                            className="chat-markdown"
                            components={markdownComponents}
                            rehypePlugins={htmlPlugins}
                            remarkPlugins={markdownPlugins}
                            smooth={false}
                          />
                        ) : (
                          <MessagePartPrimitive.Text />
                        );
                      }
                      if (part.type === 'tool-call')
                        return part.toolUI ?? <ToolCallView {...part} />;
                      if (part.type === 'file') {
                        const label = part.filename ?? 'Attachment';
                        if (part.mimeType.startsWith('image/'))
                          return (
                            <a href={part.data} target="_blank" rel="noreferrer">
                              <img
                                src={part.data}
                                alt={label}
                                className="my-2 max-h-80 max-w-full rounded-xl object-contain"
                              />
                            </a>
                          );
                        if (part.mimeType.startsWith('audio/'))
                          return (
                            <div className="my-2">
                              <span className="block text-sm">{label}</span>
                              <audio controls preload="none" src={part.data}>
                                Your browser does not support audio playback.
                              </audio>
                            </div>
                          );
                        return (
                          <a
                            className="my-2 block break-all text-sm underline"
                            href={part.data}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {label}
                          </a>
                        );
                      }
                      return null;
                    }}
                  </MessagePrimitive.Parts>
                  <MessagePrimitive.Error>
                    <ErrorPrimitive.Root role="alert">
                      <ErrorPrimitive.Message />
                    </ErrorPrimitive.Root>
                  </MessagePrimitive.Error>
                </MessagePrimitive.Root>
              )}
            </ThreadPrimitive.Messages>
          </ThreadPrimitive.Viewport>
          {spoken.controls}
          <ComposerPrimitive.Root className="flex flex-col gap-2 rounded-[28px] border border-border bg-card p-2 shadow-sm transition-colors focus-within:border-foreground/30 focus-within:shadow-md">
            {showVoiceMode && voiceState === 'listening' ? (
              <VoiceListeningPanel
                elapsed={voice.elapsed}
                onCancel={voice.cancel}
                onStop={voice.stop}
                stopping={voice.stopping}
                transcript={voice.transcript}
              />
            ) : (
              <>
                {showVoiceMode && (
                  <VoiceDock
                    generationActive={generationActive}
                    onStop={stopVoiceResponse}
                    state={voiceState === 'speaking' ? 'speaking' : 'thinking'}
                  />
                )}
                <div className="flex w-full items-end gap-2">
                  <VoiceMicButton onClick={startVoice} />
                  <ComposerPrimitive.Input
                    aria-label="Message"
                    placeholder="Ask anything"
                    rows={1}
                    className="max-h-40 min-h-10 min-w-0 flex-1 resize-none bg-transparent px-3 py-2.5 text-base leading-5 outline-none placeholder:text-muted-foreground"
                  />
                  <AuiIf condition={(state) => !state.thread.isRunning}>
                    <ComposerPrimitive.Send
                      aria-label="Send"
                      className="flex size-10 shrink-0 items-center justify-center rounded-full bg-foreground text-background transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:bg-muted disabled:text-muted-foreground disabled:opacity-60"
                    >
                      <ArrowUp aria-hidden="true" className="size-5" strokeWidth={2.5} />
                    </ComposerPrimitive.Send>
                  </AuiIf>
                  <AuiIf condition={(state) => state.thread.isRunning && !showVoiceMode}>
                    <ComposerPrimitive.Cancel
                      aria-label="Stop"
                      className="flex size-10 shrink-0 items-center justify-center rounded-full bg-foreground text-background transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                    >
                      <Square aria-hidden="true" className="size-3.5 fill-current" />
                    </ComposerPrimitive.Cancel>
                  </AuiIf>
                </div>
              </>
            )}
          </ComposerPrimitive.Root>
          {voice.error && (
            <div
              role="alert"
              className="mt-2 rounded-xl border border-border bg-background px-3 py-2 text-sm"
            >
              {voice.error}
            </div>
          )}
          <p className="mt-1 px-3 text-xs text-muted-foreground">
            Voice input may use your browser’s speech provider.
          </p>
        </ThreadPrimitive.Root>
      </div>
    </AssistantRuntimeProvider>
  );
}
