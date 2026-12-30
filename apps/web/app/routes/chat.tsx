import {
  AuiIf,
  AssistantRuntimeProvider,
  ComposerPrimitive,
  MessagePrimitive,
  ErrorPrimitive,
  MessagePartPrimitive,
  ThreadPrimitive,
  useAuiState,
  useLocalRuntime,
  type ThreadMessage,
  type ThreadMessageLike,
  type ToolCallMessagePartProps,
} from '@assistant-ui/react';
import {
  chatMessageFilesSchema,
  chatMessageToolCallsSchema,
  toolResultSchema,
} from '@hominem/chat';
import { ArrowUp, Brain, Menu, Square } from 'lucide-react';
import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouteLoaderData } from 'react-router';
import { z } from 'zod';

import { ToolCall } from '~/components/assistant-ui/elements/tool-call';
import { BrainDumpDialog } from '~/components/chat/brain-dump-dialog';
import {
  ComposerAddImageButton,
  ComposerAttachmentPreviews,
  MessageAttachments,
} from '~/components/chat/chat-attachments';
import { ChatConversationList } from '~/components/chat/chat-conversation-list';
import { ChatConversationMenu } from '~/components/chat/chat-conversation-menu';
import { ChatMessageCopy } from '~/components/chat/chat-message-copy';
import { useChatShell } from '~/components/chat/chat-shell-context';
import { ChatConversationLoading, ChatLoadError } from '~/components/chat/chat-state';
import { MarkdownReply } from '~/components/chat/markdown-reply';
import { ReplyBlocks } from '~/components/chat/reply-blocks';
import { useSpokenReply } from '~/components/chat/spoken-reply';
import { ToolApprovalCard } from '~/components/chat/tool-approval-card';
import { useSpeechInput } from '~/components/chat/use-speech-input';
import { VoiceDock, VoiceListeningPanel, VoiceMicButton } from '~/components/chat/voice-ui';
import { PageContainer } from '~/components/design/page-container';
import { createChatAttachmentAdapter } from '~/lib/chat-attachments';
import {
  createChatAdapter,
  respondToToolConfirmation,
  type PendingToolApproval,
  type PendingToolConfirmation,
} from '~/lib/chat-spike';
import type { loader as rootLoader } from '~/root';

const EMPTY_PROMPTS = [
  'How did this month go?',
  'What did I spend on groceries?',
  'What needs doing today?',
] as const;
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

const messagesSchema = z.array(
  z.object({
    id: z.string(),
    role: z.enum(['user', 'assistant', 'system', 'tool']),
    content: z.string(),
    files: chatMessageFilesSchema.optional(),
    toolCalls: chatMessageToolCallsSchema.optional(),
    toolResults: z.array(toolResultSchema).optional(),
    blocks: z.array(z.unknown()).optional(),
  }),
);

type ChatMessageRecord = z.infer<typeof messagesSchema>[number];

type ReplyBlocksIndex = {
  byMessageId: Record<string, unknown[]>;
  byToolCallId: Record<string, unknown[]>;
};

const EMPTY_REPLY_BLOCKS: ReplyBlocksIndex = { byMessageId: {}, byToolCallId: {} };

function indexReplyBlocks(messages: readonly ChatMessageRecord[]): ReplyBlocksIndex {
  const byMessageId: Record<string, unknown[]> = {};
  const byToolCallId: Record<string, unknown[]> = {};
  for (const message of messages) {
    const blocks = message.blocks;
    if (!blocks?.length) continue;
    byMessageId[message.id] = blocks;
    for (const block of blocks) {
      const parsed = z
        .object({ source: z.object({ toolCallId: z.string().min(1) }).optional() })
        .safeParse(block);
      const toolCallId = parsed.success ? parsed.data.source?.toolCallId : undefined;
      if (toolCallId) (byToolCallId[toolCallId] ??= []).push(block);
    }
  }
  return { byMessageId, byToolCallId };
}

function blocksForMessage(message: ThreadMessage, index: ReplyBlocksIndex): unknown[] {
  const own = index.byMessageId[message.id];
  if (own?.length) return own;
  const toolCallIds = message.content.flatMap((part) =>
    part.type === 'tool-call' ? [part.toolCallId] : [],
  );
  return toolCallIds.flatMap((toolCallId) => index.byToolCallId[toolCallId] ?? []);
}

async function readJson(url: string): Promise<unknown> {
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return response.json();
}

async function loadChatMessages(baseUrl: string, chatId: string): Promise<ChatMessageRecord[]> {
  let offset = 0;
  let all: ChatMessageRecord[] = [];
  while (true) {
    const page = messagesSchema.parse(
      await readJson(
        `${baseUrl}/api/chats/${encodeURIComponent(chatId)}/messages?limit=100&offset=${offset}`,
      ),
    );
    all = [...page, ...all];
    if (page.length < 100) break;
    offset += 100;
  }
  return all;
}

function findPendingToolConfirmation(
  messages: readonly ChatMessageRecord[],
): PendingToolConfirmation | undefined {
  for (const message of [...messages].reverse()) {
    if (message.role !== 'assistant') continue;
    const call = message.toolCalls?.find((toolCall) => toolCall.confirmationStatus === 'pending');
    if (!call) continue;
    return {
      messageId: message.id,
      toolCallId: call.toolCallId,
      toolName: call.toolName,
      args: z.record(z.string(), z.json()).parse(call.args),
      argsText: JSON.stringify(call.args),
      preview: call.preview ?? null,
    };
  }
  return undefined;
}

function toThreadMessages(all: readonly ChatMessageRecord[], baseUrl: string): ThreadMessageLike[] {
  return all.flatMap<ThreadMessageLike>((message) => {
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
            const result = message.toolResults?.find((item) => item.callId === call.toolCallId);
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
}

export default function ChatSpike() {
  const root = useRouteLoaderData<typeof rootLoader>('root');
  const baseUrl = root?.apiBaseUrl ?? '';
  const shell = useChatShell();
  const [open, setOpen] = useState(false);
  if (!shell) throw new Error('ChatSpike must render inside ChatShellProvider');

  return (
    <section className="workspace-page flex min-h-0 w-full flex-1 flex-col">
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
            className="absolute inset-y-0 left-0 z-20 flex w-72 flex-col overflow-hidden border-r border-border bg-background p-4 shadow-lg md:hidden"
          >
            <ChatConversationList onNavigate={() => setOpen(false)} />
          </aside>
        )}
        <div className="relative flex min-w-0 flex-1 flex-col">
          <button
            type="button"
            aria-label={open ? 'Hide conversations' : 'Show conversations'}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="absolute left-0 top-0 z-30 flex size-10 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground md:hidden"
          >
            <Menu className="size-5" />
          </button>
          <ChatSession
            key={shell.selected ?? `new-${shell.newKey}`}
            baseUrl={baseUrl}
            chatId={shell.selected}
            onAccepted={shell.onAccepted}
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
  const [data, setData] = useState<
    | {
        messages: ThreadMessageLike[];
        blocks: ReplyBlocksIndex;
        pendingConfirmation?: PendingToolConfirmation;
      }
    | undefined
  >(
    chatId
      ? undefined
      : { messages: [], blocks: EMPTY_REPLY_BLOCKS, pendingConfirmation: undefined },
  );
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const reload = useCallback(() => {
    setData(undefined);
    setRetry((value) => value + 1);
  }, []);
  useEffect(() => {
    if (!chatId) return;
    let cancelled = false;
    async function load() {
      setError(false);
      try {
        const all = await loadChatMessages(baseUrl, chatId!);
        if (!cancelled) {
          setData({
            messages: toThreadMessages(all, baseUrl),
            blocks: indexReplyBlocks(all),
            pendingConfirmation: findPendingToolConfirmation(all),
          });
        }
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
  if (!data) return <ChatConversationLoading />;
  return (
    <ChatThread
      baseUrl={baseUrl}
      chatId={chatId}
      initialMessages={data.messages}
      initialBlocks={data.blocks}
      pendingConfirmation={data.pendingConfirmation}
      onAccepted={onAccepted}
      onReload={reload}
    />
  );
}

function useReplyBlocks(
  baseUrl: string,
  chatId: string | undefined,
  initialBlocks: ReplyBlocksIndex,
) {
  const activeChatId = useRef(chatId);
  const refreshSequence = useRef(0);
  const [replyBlocks, setReplyBlocks] = useState(initialBlocks);
  const setChatId = useCallback((id: string) => {
    activeChatId.current = id;
  }, []);
  const refresh = useCallback(() => {
    const id = activeChatId.current;
    if (!id) return;
    const sequence = ++refreshSequence.current;
    void loadChatMessages(baseUrl, id)
      .then((messages) => {
        if (sequence === refreshSequence.current) {
          setReplyBlocks(indexReplyBlocks(messages));
        }
      })
      .catch(() => undefined);
  }, [baseUrl]);
  useEffect(
    () => () => {
      refreshSequence.current += 1;
    },
    [],
  );
  return { replyBlocks, setChatId, refresh };
}

function ComposerSendButton() {
  const hasFailedAttachment = useAuiState((state) =>
    state.composer.attachments.some(
      (attachment) =>
        attachment.status.type === 'incomplete' && attachment.status.reason === 'error',
    ),
  );
  return (
    <ComposerPrimitive.Send
      aria-label="Send"
      disabled={hasFailedAttachment}
      title={hasFailedAttachment ? 'Remove failed images before sending' : undefined}
      className="flex size-10 shrink-0 items-center justify-center rounded-full bg-foreground text-background transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:bg-muted disabled:text-muted-foreground disabled:opacity-60"
    >
      <ArrowUp aria-hidden="true" className="size-5" strokeWidth={2.5} />
    </ComposerPrimitive.Send>
  );
}

function ComposerTrailingAction({ onVoice }: { onVoice: () => void }) {
  const isEmpty = useAuiState((state) => state.composer.isEmpty);
  const reduceMotion = useReducedMotion();
  const transition = {
    duration: reduceMotion ? 0.08 : 0.16,
    ease: [0.23, 1, 0.32, 1] as const,
  };
  const hidden = reduceMotion ? 'none' : 'scale(0.65) rotate(-35deg)';
  const visible = reduceMotion ? 'none' : 'scale(1) rotate(0deg)';
  const exit = reduceMotion ? 'none' : 'scale(0.65) rotate(35deg)';
  return (
    <div className="relative size-10 shrink-0">
      <AnimatePresence initial={false}>
        {isEmpty ? (
          <m.div
            animate={{ opacity: 1, transform: visible }}
            className="absolute inset-0"
            exit={{ opacity: 0, transform: exit }}
            initial={{ opacity: 0, transform: hidden }}
            key="voice"
            transition={transition}
          >
            <VoiceMicButton onClick={onVoice} />
          </m.div>
        ) : (
          <m.div
            animate={{ opacity: 1, transform: visible }}
            className="absolute inset-0"
            exit={{ opacity: 0, transform: exit }}
            initial={{ opacity: 0, transform: hidden }}
            key="send"
            transition={transition}
          >
            <ComposerSendButton />
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function ChatThread({
  baseUrl,
  chatId,
  initialMessages,
  initialBlocks,
  pendingConfirmation,
  onAccepted,
  onReload,
}: {
  baseUrl: string;
  chatId?: string;
  initialMessages: ThreadMessageLike[];
  initialBlocks: ReplyBlocksIndex;
  pendingConfirmation?: PendingToolConfirmation;
  onAccepted: (id: string) => void;
  onReload: () => void;
}) {
  const voiceTurn = useRef(false);
  const [brainDumpOpen, setBrainDumpOpen] = useState(false);
  const [generationActive, setGenerationActive] = useState(false);
  const [liveApproval, setLiveApproval] = useState<PendingToolApproval | null>(null);
  const [approvalBusy, setApprovalBusy] = useState(false);
  const [approvalError, setApprovalError] = useState<string | null>(null);
  const [voiceMode, setVoiceMode] = useState(false);
  const [acceptedChatId, setAcceptedChatId] = useState<string>();
  const [usageRevision, setUsageRevision] = useState(0);
  const usageChatId = chatId ?? acceptedChatId;
  const {
    replyBlocks,
    setChatId,
    refresh: refreshReplyBlocks,
  } = useReplyBlocks(baseUrl, chatId, initialBlocks);
  const spoken = useSpokenReply(baseUrl);
  const handleAccepted = useCallback(
    (id: string) => {
      setChatId(id);
      setAcceptedChatId(id);
      onAccepted(id);
    },
    [onAccepted, setChatId],
  );
  const handleRunChange = useCallback(
    (running: boolean) => {
      setGenerationActive(running);
      if (!running) {
        refreshReplyBlocks();
        setUsageRevision((value) => value + 1);
      }
    },
    [refreshReplyBlocks],
  );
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
    () =>
      createChatAdapter(baseUrl, chatId, handleAccepted, speech, handleRunChange, setLiveApproval),
    [baseUrl, chatId, handleAccepted, handleRunChange, speech],
  );
  const attachmentAdapter = useMemo(() => createChatAttachmentAdapter({ baseUrl }), [baseUrl]);
  const runtime = useLocalRuntime(adapter, {
    initialMessages,
    adapters: { attachments: attachmentAdapter },
  });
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
  const answerPersistedApproval = useCallback(
    async (approved: boolean) => {
      if (!chatId || !pendingConfirmation) return;
      setApprovalBusy(true);
      setApprovalError(null);
      try {
        await respondToToolConfirmation({
          baseUrl,
          chatId,
          confirmation: pendingConfirmation,
          approved,
        });
        onReload();
      } catch (error) {
        setApprovalError(
          error instanceof Error ? error.message : 'Could not answer the tool confirmation.',
        );
        setApprovalBusy(false);
      }
    },
    [baseUrl, chatId, onReload, pendingConfirmation],
  );
  const persistedApproval = useMemo<PendingToolApproval | null>(
    () =>
      pendingConfirmation
        ? {
            ...pendingConfirmation,
            respond: (approved) => {
              void answerPersistedApproval(approved);
            },
          }
        : null,
    [answerPersistedApproval, pendingConfirmation],
  );
  const shownApproval = liveApproval ?? persistedApproval;
  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <PageContainer
        width="column"
        className="chat-state-enter mx-auto flex min-h-0 flex-1 flex-col px-4 sm:px-6"
      >
        <div className="flex shrink-0 justify-end px-1 pt-3">
          <ChatConversationMenu chatId={usageChatId} revision={usageRevision} />
        </div>
        <ThreadPrimitive.Root className="flex min-h-0 flex-1 flex-col">
          <ThreadPrimitive.Viewport className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pb-6 pt-3">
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
                <p className="text-base font-medium text-foreground">What should we look at?</p>
                <div className="flex max-w-lg flex-wrap justify-center gap-2">
                  <button
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
                    onClick={() => setBrainDumpOpen(true)}
                    type="button"
                  >
                    <Brain aria-hidden="true" className="size-4" />
                    Brain dump
                  </button>
                  {EMPTY_PROMPTS.map((prompt) => (
                    <button
                      className="rounded-full border border-border bg-card px-4 py-2 text-sm text-foreground transition-colors hover:bg-muted"
                      key={prompt}
                      onClick={() => {
                        runtime.thread.composer.setText(prompt);
                        runtime.thread.composer.send();
                      }}
                      type="button"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            </AuiIf>
            <ThreadPrimitive.Messages>
              {({ message }) => {
                const blocks =
                  message.role === 'assistant' ? blocksForMessage(message, replyBlocks) : [];
                const text = message.content
                  .flatMap((part) => (part.type === 'text' ? [part.text] : []))
                  .join('\n')
                  .trim();
                return (
                  <MessagePrimitive.Root
                    className={
                      message.role === 'user'
                        ? 'group ml-auto max-w-full rounded-xl bg-muted p-3'
                        : 'group mr-auto max-w-full min-w-0 p-3'
                    }
                  >
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="block text-xs font-semibold">
                        {message.role === 'user' ? 'You' : 'Assistant'}
                      </span>
                      <ChatMessageCopy text={text} />
                    </div>
                    {message.role === 'user' ? <MessageAttachments /> : null}
                    <MessagePrimitive.Parts>
                      {({ part }) => {
                        if (part.type === 'text') {
                          return message.role === 'assistant' ? (
                            <MarkdownReply />
                          ) : (
                            <MessagePartPrimitive.Text />
                          );
                        }
                        if (part.type === 'tool-call') {
                          if (shownApproval && part.toolCallId === shownApproval.toolCallId) {
                            return (
                              <ToolApprovalCard
                                approval={shownApproval}
                                disabled={approvalBusy}
                                error={persistedApproval ? approvalError : null}
                                key={shownApproval.toolCallId}
                              />
                            );
                          }
                          return part.toolUI ?? <ToolCallView {...part} />;
                        }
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
                    {blocks.length > 0 ? <ReplyBlocks blocks={blocks} /> : null}
                    <MessagePrimitive.Error>
                      <ErrorPrimitive.Root role="alert">
                        <ErrorPrimitive.Message />
                      </ErrorPrimitive.Root>
                    </MessagePrimitive.Error>
                  </MessagePrimitive.Root>
                );
              }}
            </ThreadPrimitive.Messages>
          </ThreadPrimitive.Viewport>
          {spoken.controls}
          <ComposerPrimitive.AttachmentDropzone asChild>
            <ComposerPrimitive.Root className="flex flex-col gap-2 rounded-[28px] border border-border bg-card p-2 shadow-sm transition-colors focus-within:border-foreground/30 focus-within:shadow-md data-[dragging=true]:border-foreground/40 data-[dragging=true]:bg-muted/30">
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
                      audioRef={spoken.audioRef}
                      generationActive={generationActive}
                      onStop={stopVoiceResponse}
                      state={voiceState === 'speaking' ? 'speaking' : 'thinking'}
                    />
                  )}
                  <ComposerAttachmentPreviews />
                  <div className="flex w-full items-end gap-2">
                    <button
                      type="button"
                      aria-label="Brain dump"
                      title="Brain dump"
                      onClick={() => setBrainDumpOpen(true)}
                      className="flex size-10 shrink-0 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                    >
                      <Brain aria-hidden="true" className="size-5" />
                    </button>
                    <ComposerAddImageButton />
                    <ComposerPrimitive.Input
                      aria-label="Message"
                      placeholder="Ask anything"
                      rows={1}
                      className="max-h-40 min-h-10 min-w-0 flex-1 resize-none bg-transparent px-3 py-2.5 text-base leading-5 outline-none placeholder:text-muted-foreground"
                    />
                    <AuiIf condition={(state) => !state.thread.isRunning}>
                      <ComposerTrailingAction onVoice={startVoice} />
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
          </ComposerPrimitive.AttachmentDropzone>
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
        <BrainDumpDialog open={brainDumpOpen} onOpenChange={setBrainDumpOpen} />
      </PageContainer>
    </AssistantRuntimeProvider>
  );
}
