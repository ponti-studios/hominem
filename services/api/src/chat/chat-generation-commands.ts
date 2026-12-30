import { CHAT_MODEL, type ChatMessages } from '@hominem/ai';
import { LOCATION_TOOL_NAME, type ChatSnapshot, type GenerationEvent } from '@hominem/chat';
import { getMaxOutputTokens } from '@hominem/chat/reply-profile';
import { restoreGenerationState } from '@hominem/chat/server';
import { ChatGenerationRepository, ChatRepository } from '@hominem/db/chats';
import { db } from '@hominem/db/core';
import { runInTransaction } from '@hominem/db/transaction';
import { logger } from '@hominem/telemetry';

import { assertChatAllowed } from '../application/ai-usage.service';
import { everydayChatTools, planChatTools, toolsAtStart } from '../mcp/chat-tool-adapter';
import {
  attachImagesToLastUserMessage,
  awaitDocumentAnalysis,
} from './chat-generation-attachments';
import { ChatGenerationInputError } from './chat-generation-errors';
import { execute, send, start } from './chat-generation-execute';
import {
  buildMessages,
  formatUserContentWithContext,
  getReasoningConfig,
  toStoredUserMessageContent,
} from './chat-generation-input';
import { replay } from './chat-generation-lifecycle';
import { toHistoryEvent } from './chat-generation-snapshot';
import type {
  ChatGenerationDependencies,
  ConfirmationMessageInput,
  RegenerateInput,
  SendMessageInput,
  StartMessageInput,
} from './chat-generation-types';
import { buildChatSystemPrompt } from './chat-prompts';
import { toModelHistory, toolExchangeMessages, toToolExchanges } from './chat-transcript';
import { locationTool, withLocationTool } from './location-tool';
import { startSpeculativeReply, type SpeculativeReply } from './speculative-reply';

const TERMINAL_STATUSES = new Set(['committed', 'cancelled', 'failed']);

function replayExistingRun(input: {
  generationId: string;
  ownerUserId: string;
  status: string;
}): Promise<AsyncIterable<GenerationEvent>> {
  return replay({
    generationId: input.generationId,
    ownerUserId: input.ownerUserId,
    terminal: TERMINAL_STATUSES.has(input.status),
  });
}

// The recent conversation, both as stored and as the model should see it.
async function loadHistory(chatId: string, ownerUserId: string) {
  const messages = await ChatRepository.getMessages(db, chatId, 30, 0);
  const toolEvents = await ChatGenerationRepository.listToolEventsByAssistantMessage(db, {
    chatId,
    ownerUserId,
    assistantMessageIds: messages.flatMap((message) =>
      message.role === 'assistant' && message.toolCalls?.length ? [message.id] : [],
    ),
  });
  return { messages, toModel: (part: typeof messages) => toModelHistory(part, toolEvents) };
}

function planTools(
  dependencies: ChatGenerationDependencies,
  messages: ChatMessages[],
): ReturnType<typeof planChatTools> {
  const startedAt = Date.now();
  const plan = (dependencies.planChatTools ?? planChatTools)({ model: CHAT_MODEL, messages });
  void plan.then(
    () => logger.info('chat_tool_plan_timing', { planToolsMs: Date.now() - startedAt }),
    () => undefined,
  );
  return plan;
}

// Plans a turn's tools and, when enabled, starts its reply at the same time. The returned
// dependencies are the ones to generate with: they answer from the early reply if it still fits.
async function planTurn(
  dependencies: ChatGenerationDependencies,
  input: {
    textMessages: ChatMessages[];
    files: Parameters<typeof attachImagesToLastUserMessage>[1];
    userId: string;
    model: string;
    canShareLocation?: boolean;
  },
) {
  const planning = planTools(dependencies, input.textMessages).then((plan) =>
    input.canShareLocation ? withLocationTool(plan) : plan,
  );
  const attaching = attachImagesToLastUserMessage(input.textMessages, input.files, input.userId);
  const speculating: Promise<SpeculativeReply | null> = dependencies.speculativeReply
    ? Promise.all([attaching, everydayChatTools()]).then(([messages, everyday]) => {
        const tools = input.canShareLocation ? [...everyday, locationTool] : everyday;
        const reasoning = getReasoningConfig(input.model);
        return startSpeculativeReply(
          {
            model: input.model,
            messages,
            tools,
            toolChoice: 'auto',
            parallelToolCalls: false,
            maxTokens: getMaxOutputTokens(input.model),
            ...(reasoning ? { reasoning } : {}),
          },
          dependencies.streamChat,
        );
      })
    : Promise.resolve(null);
  try {
    const [toolPlan, messages, reply] = await Promise.all([planning, attaching, speculating]);
    reply?.settle({
      tools: toolsAtStart(toolPlan.tools),
      requiresWebSearch: toolPlan.requiresWebSearch,
    });
    return {
      toolPlan,
      messages,
      dependencies: reply ? { ...dependencies, streamChat: reply.streamChat } : dependencies,
    };
  } catch (error) {
    // Planning refused the turn: stop the reply as soon as there is one to stop.
    void speculating.then(
      (reply) => reply?.discard(),
      () => undefined,
    );
    throw error;
  }
}

// Redo the most recent attempt at a turn. `messageId` targeting an
// assistant message redoes its completed reply (deleting it and its run
// once the replacement commits); targeting a user message (e.g. right
// after editing it, once its own stale reply was already deleted) starts
// a fresh reply with nothing to supersede. `failedGenerationId` redoes an
// attempt that never produced a message (deleting its run once the
// replacement commits — there's no failure trail worth keeping once it's
// been retried). All three resolve to the same shared redoGeneration.
export async function regenerate(
  dependencies: ChatGenerationDependencies,
  input: RegenerateInput,
): Promise<AsyncIterable<GenerationEvent>> {
  const chat = await ChatRepository.getOwnedOrThrow(db, input.chatId, input.userId);
  // Check for an idempotent replay before resolving the target: once a
  // regenerate/retry commits, the attempt it superseded is deleted, so a
  // duplicate request for the *same new* generationId must not re-resolve
  // a target that may no longer exist.
  const existingRun = await ChatRepository.getGenerationRun(
    db,
    chat.id,
    input.generationId,
    input.userId,
  );
  if (existingRun) {
    return replayExistingRun({
      generationId: input.generationId,
      ownerUserId: input.userId,
      status: existingRun.status,
    });
  }
  if ('messageId' in input) {
    const target = await ChatRepository.getMessageById(db, input.chatId, input.messageId);
    if (!target) {
      throw new ChatGenerationInputError('Message not found');
    }
    if (target.role !== 'assistant' && target.role !== 'user') {
      throw new ChatGenerationInputError('Only a user or assistant message can be regenerated');
    }
    // An edited user message has no reply to supersede yet — generate a
    // fresh one directly for it. Only valid when the edit's own cleanup
    // already removed any stale reply (or later turns): otherwise this
    // would branch off a duplicate assistant message instead of
    // superseding the existing one.
    if (target.role === 'user') {
      const hasExistingReply = await ChatRepository.hasMessagesAfter(db, input.chatId, target.id);
      if (hasExistingReply) {
        throw new ChatGenerationInputError(
          'This message already has a reply — regenerate the reply instead',
        );
      }
      return redoGeneration(dependencies, {
        chat,
        userId: input.userId,
        isAdmin: input.isAdmin,
        chatId: input.chatId,
        generationId: input.generationId,
        userMessageId: target.id,
        staleGenerationId: null,
        staleAssistantMessageId: null,
        responseLength: input.responseLength,
        replyStyle: input.replyStyle,
        replyModel: input.replyModel,
        canShareLocation: input.canShareLocation,
      });
    }
    if (!target.parentMessageId) {
      throw new ChatGenerationInputError('No prior message to regenerate a reply from');
    }
    const staleRun = await ChatRepository.getGenerationRunByAssistantMessageId(
      db,
      input.chatId,
      target.id,
      input.userId,
    );
    return redoGeneration(dependencies, {
      chat,
      userId: input.userId,
      isAdmin: input.isAdmin,
      chatId: input.chatId,
      generationId: input.generationId,
      userMessageId: target.parentMessageId,
      staleGenerationId: staleRun?.id ?? null,
      staleAssistantMessageId: target.id,
      responseLength: input.responseLength,
      replyStyle: input.replyStyle,
      replyModel: input.replyModel,
      canShareLocation: input.canShareLocation,
    });
  }

  const failedRun = await ChatRepository.getGenerationRun(
    db,
    input.chatId,
    input.failedGenerationId,
    input.userId,
  );
  if (!failedRun || failedRun.status !== 'failed' || !failedRun.userMessageId) {
    throw new ChatGenerationInputError(
      'Only a failed generation with a user message can be retried',
    );
  }
  return redoGeneration(dependencies, {
    chat,
    userId: input.userId,
    isAdmin: input.isAdmin,
    chatId: input.chatId,
    generationId: input.generationId,
    userMessageId: failedRun.userMessageId,
    staleGenerationId: failedRun.id,
    staleAssistantMessageId: null,
    responseLength: input.responseLength,
    replyStyle: input.replyStyle,
    replyModel: input.replyModel,
    canShareLocation: input.canShareLocation,
  });
}

export async function startMessage(
  dependencies: ChatGenerationDependencies,
  input: StartMessageInput,
): Promise<AsyncIterable<GenerationEvent>> {
  const existingRun = await ChatRepository.getGenerationRunById(
    db,
    input.generationId,
    input.userId,
  );
  if (existingRun) {
    return replayExistingRun({
      generationId: input.generationId,
      ownerUserId: input.userId,
      status: existingRun.status,
    });
  }
  // After the replay check, so a retried request still gets the reply it already paid for.
  const [, resolvedFiles] = await Promise.all([
    assertChatAllowed(input.userId),
    ChatRepository.resolveChatFiles(db, input.userId, input.fileIds),
  ]);
  const files = await awaitDocumentAnalysis(resolvedFiles, input.userId);
  const storedContent = toStoredUserMessageContent(input.message, files);
  if (!storedContent) throw new ChatGenerationInputError('Message or fileIds is required');
  const textMessages = buildMessages(
    [],
    formatUserContentWithContext(input.message, [], files),
    buildChatSystemPrompt(input.responseLength, undefined, input.replyStyle),
    input.responseLength,
  );
  // Tool planning reads text; only the model request carries the images.
  const { toolPlan, messages, created, turnDependencies } = await planTurn(dependencies, {
    textMessages,
    files,
    userId: input.userId,
    model: input.replyModel ?? CHAT_MODEL,
    canShareLocation: input.canShareLocation,
  }).then(async ({ toolPlan, messages, dependencies: turnDependencies }) => {
    const created = await runInTransaction(async (trx) => {
      const chat = await ChatRepository.create(trx, { userId: input.userId, title: input.title });
      const userMessage = await ChatRepository.insertMessage(trx, {
        chatId: chat.id,
        authorUserId: input.userId,
        role: 'user',
        content: storedContent,
        files: files.length > 0 ? files : null,
      });
      await ChatRepository.touchLastMessage(trx, chat.id);
      await ChatRepository.createGenerationRun(trx, {
        id: input.generationId,
        chatId: chat.id,
        ownerUserId: input.userId,
        kind: 'start',
        userMessageId: userMessage.id,
      });
      return { chat, userMessage };
    });
    return { toolPlan, messages, created, turnDependencies };
  });
  return start(turnDependencies, {
    chat: created.chat,
    userId: input.userId,
    isAdmin: input.isAdmin,
    generationId: input.generationId,
    chatId: created.chat.id,
    model: input.replyModel ?? CHAT_MODEL,
    messages,
    tools: toolPlan.tools,
    toolPlan: toolPlan.steps,
    requiresToolCall: toolPlan.requiresLookup,
    requiresWebSearch: toolPlan.requiresWebSearch,
    maxTokens: getMaxOutputTokens(input.replyModel ?? CHAT_MODEL),
    reasoning: getReasoningConfig(input.replyModel ?? CHAT_MODEL),
    userMessageId: created.userMessage.id,
    userMessage: created.userMessage,
    responseModality: input.responseModality,
  });
}

export async function sendMessage(
  dependencies: ChatGenerationDependencies,
  input: SendMessageInput,
): Promise<AsyncIterable<GenerationEvent>> {
  // Before the allowance check, so a retried request still gets the reply it already paid for.
  const existingRun = await ChatRepository.getGenerationRun(
    db,
    input.chatId,
    input.generationId,
    input.userId,
  );
  if (existingRun)
    return replayExistingRun({
      generationId: input.generationId,
      ownerUserId: input.userId,
      status: existingRun.status,
    });
  const [, chat, history, notes, resolvedFiles] = await Promise.all([
    assertChatAllowed(input.userId),
    ChatRepository.getOwnedOrThrow(db, input.chatId, input.userId),
    loadHistory(input.chatId, input.userId),
    ChatRepository.getChatSourceContext(db, input.chatId),
    ChatRepository.resolveChatFiles(db, input.userId, input.fileIds),
  ]);
  const files = await awaitDocumentAnalysis(resolvedFiles, input.userId);
  const storedContent = toStoredUserMessageContent(input.message, files);
  if (!storedContent) throw new ChatGenerationInputError('Message or fileIds is required');

  const textMessages = buildMessages(
    history.toModel(history.messages),
    formatUserContentWithContext(input.message, notes, files),
    buildChatSystemPrompt(input.responseLength, undefined, input.replyStyle),
    input.responseLength,
  );
  const { toolPlan, messages, userMessage, turnDependencies } = await planTurn(dependencies, {
    textMessages,
    files,
    userId: input.userId,
    model: input.replyModel ?? CHAT_MODEL,
    canShareLocation: input.canShareLocation,
  }).then(async ({ toolPlan, messages, dependencies: turnDependencies }) => {
    const userMessage = await runInTransaction(async (trx) => {
      const userMessage = await ChatRepository.insertMessage(trx, {
        chatId: input.chatId,
        authorUserId: input.userId,
        role: 'user',
        content: storedContent,
        files: files.length > 0 ? files : null,
      });
      await ChatRepository.touchLastMessage(trx, input.chatId);
      await ChatRepository.createGenerationRun(trx, {
        id: input.generationId,
        chatId: input.chatId,
        ownerUserId: input.userId,
        kind: 'send',
        userMessageId: userMessage.id,
      });
      return userMessage;
    });
    return { toolPlan, messages, userMessage, turnDependencies };
  });
  return send(turnDependencies, {
    chat,
    userId: input.userId,
    isAdmin: input.isAdmin,
    generationId: input.generationId,
    chatId: input.chatId,
    model: input.replyModel ?? CHAT_MODEL,
    messages,
    tools: toolPlan.tools,
    toolPlan: toolPlan.steps,
    requiresToolCall: toolPlan.requiresLookup,
    requiresWebSearch: toolPlan.requiresWebSearch,
    maxTokens: getMaxOutputTokens(input.replyModel ?? CHAT_MODEL),
    reasoning: getReasoningConfig(input.replyModel ?? CHAT_MODEL),
    userMessageId: userMessage.id,
    userMessage,
    responseModality: input.responseModality,
  });
}

// Shared by regenerate's two branches: rerun the LLM against the same chat
// history and land a brand-new generation for the same user message.
async function redoGeneration(
  dependencies: ChatGenerationDependencies,
  input: {
    chat: ChatSnapshot;
    userId: string;
    chatId: string;
    generationId: string;
    userMessageId: string;
    staleGenerationId: string | null;
    staleAssistantMessageId: string | null;
    isAdmin?: boolean;
    responseLength?: 'brief' | 'standard' | 'deep';
    replyStyle?: 'partner' | 'friend' | 'straight';
    replyModel?: string;
    canShareLocation?: boolean;
  },
): Promise<AsyncIterable<GenerationEvent>> {
  const [, history, notes] = await Promise.all([
    assertChatAllowed(input.userId),
    loadHistory(input.chatId, input.userId),
    ChatRepository.getChatSourceContext(db, input.chatId),
  ]);
  const userMessageIndex = history.messages.findIndex(
    (message) => message.id === input.userMessageId,
  );
  const userMessage = history.messages[userMessageIndex];
  if (!userMessage || userMessage.role !== 'user') {
    throw new ChatGenerationInputError('The message being answered was not found');
  }
  const textMessages = buildMessages(
    history.toModel(history.messages.slice(0, userMessageIndex)),
    formatUserContentWithContext(userMessage.content, notes, userMessage.files ?? []),
    buildChatSystemPrompt(input.responseLength, undefined, input.replyStyle),
    input.responseLength,
  );
  const {
    toolPlan,
    messages,
    dependencies: turnDependencies,
  } = await planTurn(dependencies, {
    textMessages,
    files: userMessage.files ?? [],
    userId: input.userId,
    model: input.replyModel ?? CHAT_MODEL,
    canShareLocation: input.canShareLocation,
  });
  await ChatRepository.createGenerationRun(db, {
    id: input.generationId,
    chatId: input.chatId,
    ownerUserId: input.userId,
    kind: 'send',
    userMessageId: input.userMessageId,
  });
  return send(turnDependencies, {
    chat: input.chat,
    userId: input.userId,
    isAdmin: input.isAdmin,
    generationId: input.generationId,
    chatId: input.chatId,
    model: input.replyModel ?? CHAT_MODEL,
    messages,
    tools: toolPlan.tools,
    toolPlan: toolPlan.steps,
    requiresToolCall: toolPlan.requiresLookup,
    requiresWebSearch: toolPlan.requiresWebSearch,
    maxTokens: getMaxOutputTokens(input.replyModel ?? CHAT_MODEL),
    reasoning: getReasoningConfig(input.replyModel ?? CHAT_MODEL),
    userMessageId: input.userMessageId,
    staleGenerationId: input.staleGenerationId,
    staleAssistantMessageId: input.staleAssistantMessageId,
  });
}

export async function respondToConfirmation(
  dependencies: ChatGenerationDependencies,
  input: ConfirmationMessageInput,
): Promise<AsyncIterable<GenerationEvent>> {
  await assertChatAllowed(input.userId);
  const chat = await ChatRepository.getOwnedOrThrow(db, input.chatId, input.userId);
  const message = await ChatRepository.getMessageById(db, chat.id, input.messageId);
  const pendingCall = message?.toolCalls?.find((call) => call.toolCallId === input.toolCallId);
  if (!message || message.role !== 'assistant' || !pendingCall) {
    throw new ChatGenerationInputError('Tool call not found');
  }
  if (pendingCall.confirmationStatus !== 'pending') {
    throw new ChatGenerationInputError('Tool call is not awaiting confirmation');
  }
  const run = await ChatRepository.getAwaitingGenerationRunForAssistantMessage(
    db,
    input.chatId,
    input.messageId,
    input.userId,
  );
  if (!run) throw new ChatGenerationInputError('Generation is not awaiting confirmation');

  const [history, events] = await Promise.all([
    loadHistory(input.chatId, input.userId),
    ChatGenerationRepository.listEvents(db, run.id, input.userId, 0),
  ]);
  const pendingMessageIndex = history.messages.findIndex((entry) => entry.id === input.messageId);
  const priorHistory =
    pendingMessageIndex === -1 ? history.messages : history.messages.slice(0, pendingMessageIndex);
  const messages: ChatMessages[] = [
    {
      role: 'system',
      content: buildChatSystemPrompt(input.responseLength, undefined, input.replyStyle),
    },
    ...history.toModel(priorHistory),
    // What this same turn looked up before it stopped to ask.
    ...toolExchangeMessages(toToolExchanges(events.map((event) => event.payload))),
    {
      role: 'assistant',
      content: message.content || null,
      toolCalls: [
        {
          id: input.toolCallId,
          type: 'function',
          function: {
            name: pendingCall.toolName,
            arguments: JSON.stringify(pendingCall.args),
          },
        },
      ],
    },
    ...(input.approved
      ? []
      : [
          {
            role: 'tool' as const,
            toolCallId: input.toolCallId,
            content: JSON.stringify({ error: 'User rejected tool call' }),
          },
        ]),
  ];
  const planned = await planTools(dependencies, messages);
  const toolPlan =
    input.canShareLocation || pendingCall.toolName === LOCATION_TOOL_NAME
      ? withLocationTool(planned)
      : planned;
  const initialState = {
    ...restoreGenerationState(run.id, events.map(toHistoryEvent)),
    // The checkpoint contains the approval prompt. A resumed generation
    // must start a fresh assistant body so that prompt text is not appended
    // to the post-approval response.
    assistantText: '',
    reasoningText: '',
  };
  return execute(dependencies, {
    chat,
    userId: input.userId,
    isAdmin: input.isAdmin,
    generationId: run.id,
    chatId: chat.id,
    model: input.replyModel ?? CHAT_MODEL,
    messages,
    tools: toolPlan.tools,
    toolPlan: toolPlan.steps,
    requiresToolCall: toolPlan.requiresLookup,
    requiresWebSearch: toolPlan.requiresWebSearch,
    maxTokens: getMaxOutputTokens(input.replyModel ?? CHAT_MODEL),
    reasoning: getReasoningConfig(input.replyModel ?? CHAT_MODEL),
    userMessageId: null,
    targetAssistantMessageId: input.messageId,
    kind: 'send',
    resume: true,
    deviceLocation: input.location,
    // A spoken question stays spoken after the pause for the phone's location.
    responseModality: pendingCall.preview?.['responseModality'] === 'audio' ? 'audio' : undefined,
    initialState,
    initialInput: input.approved
      ? { type: 'confirmation-approved', callId: input.toolCallId }
      : {
          type: 'confirmation-rejected',
          callId: input.toolCallId,
          reason: 'User rejected tool call',
        },
    confirmation: {
      messageId: input.messageId,
      toolCallId: input.toolCallId,
      approved: input.approved,
    },
  });
}
