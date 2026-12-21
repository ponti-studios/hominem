import { persistCommand, phaseCommands, toolCallIdempotencyKey } from './shared';
import { trimToLastSentence } from './truncation';
import type {
  GenerationHistoryEventPayload,
  GenerationInput,
  GenerationState,
  GenerationStep,
  GenerationToolCall,
  ToolResult,
} from './types';

export const MAX_TOOL_CALLS_PER_GENERATION = 50;

export const TOOL_CALL_LIMIT_REACHED_MESSAGE =
  "I couldn't finish that request because it needed too many lookups. Please rephrase or narrow it.";

function toolCallLimitReached(state: GenerationState): GenerationStep {
  return {
    state: {
      ...state,
      phase: 'saving',
      assistantText: TOOL_CALL_LIMIT_REACHED_MESSAGE,
      requestedToolCalls: [],
      pendingToolCalls: [],
      activeToolCall: null,
    },
    commands: [...phaseCommands(state.generationId, 'saving'), { type: 'save-generation' }],
  };
}

// The only way a call starts running, so a call that needs approval cannot reach execute-tool
// from anywhere in a batch without passing the check here.
function runNextToolCall(state: GenerationState, call: GenerationToolCall): GenerationStep {
  if (state.confirmationCallIds.includes(call.id)) {
    return {
      state: {
        ...state,
        phase: 'awaiting_confirmation',
        activeToolCall: null,
        pendingToolCalls: state.pendingToolCalls.slice(1),
        pendingConfirmation: call,
      },
      commands: [
        persistCommand(state.generationId, { type: 'confirmation.required', call }),
        ...phaseCommands(state.generationId, 'awaiting_confirmation'),
        {
          type: 'preview-tool',
          call,
          idempotencyKey: toolCallIdempotencyKey(state.generationId, call),
        },
      ],
    };
  }
  if (state.toolCallCount >= MAX_TOOL_CALLS_PER_GENERATION) {
    return toolCallLimitReached(state);
  }
  return {
    state: {
      ...state,
      toolCallCount: state.toolCallCount + 1,
      activeToolCall: call,
      pendingToolCalls: state.pendingToolCalls.slice(1),
    },
    commands: [
      persistCommand(state.generationId, { type: 'tool.requested', call }),
      {
        type: 'execute-tool',
        call,
        idempotencyKey: toolCallIdempotencyKey(state.generationId, call),
      },
    ],
  };
}

export function reduceProviderTurnCompleted(
  state: GenerationState,
  input: Extract<GenerationInput, { type: 'provider-turn-completed' }>,
): GenerationStep {
  const calls = state.requestedToolCalls.filter((call) => call.name);
  if (calls.length === 0) {
    const assistantText = input.outputTruncated
      ? trimToLastSentence(state.assistantText) || state.assistantText
      : state.assistantText;
    return {
      state: { ...state, assistantText, phase: 'saving', requestedToolCalls: [] },
      commands: [...phaseCommands(state.generationId, 'saving'), { type: 'save-generation' }],
    };
  }

  const first = calls[0]!;
  return runNextToolCall(
    {
      ...state,
      requestedToolCalls: calls,
      toolCalls: [...state.toolCalls, ...calls],
      pendingToolCalls: calls,
      confirmationCallIds: input.confirmationCallIds,
    },
    first,
  );
}

export function reduceToolResult(state: GenerationState, result: ToolResult): GenerationStep {
  const nextCall = state.pendingToolCalls[0];
  const resultEvent: GenerationHistoryEventPayload = result.error
    ? { type: 'tool.failed', result }
    : { type: 'tool.completed', result };
  const nextState = {
    ...state,
    activeToolCall: null,
    completedToolResults: [...state.completedToolResults, result],
  };

  if (nextCall) {
    const next = runNextToolCall(nextState, nextCall);
    return {
      state: next.state,
      commands: [persistCommand(state.generationId, resultEvent), ...next.commands],
    };
  }

  const turnId = `${state.generationId}:${state.iteration + 1}`;
  return {
    state: {
      ...nextState,
      phase: 'running',
      iteration: state.iteration + 1,
      turnId,
      requestedToolCalls: [],
    },
    commands: [
      persistCommand(state.generationId, resultEvent),
      ...phaseCommands(state.generationId, 'running'),
      { type: 'open-provider-turn', turnId, iteration: state.iteration + 1 },
    ],
  };
}

export function reduceConfirmationApproved(
  state: GenerationState,
  input: { callId: string },
): GenerationStep {
  if (state.pendingConfirmation?.id !== input.callId) return { state, commands: [] };

  const approved = runNextToolCall(
    {
      ...state,
      phase: 'running',
      pendingConfirmation: null,
      confirmationCallIds: state.confirmationCallIds.filter((id) => id !== input.callId),
      pendingToolCalls: [state.pendingConfirmation, ...state.pendingToolCalls],
    },
    state.pendingConfirmation,
  );
  return {
    state: approved.state,
    commands: [
      persistCommand(state.generationId, { type: 'confirmation.approved', callId: input.callId }),
      ...approved.commands,
    ],
  };
}

export function reduceConfirmationRejected(
  state: GenerationState,
  input: { callId: string; reason: string },
): GenerationStep {
  if (state.pendingConfirmation?.id !== input.callId) return { state, commands: [] };

  const rejected = reduceToolResult(
    { ...state, phase: 'running', pendingConfirmation: null },
    {
      callId: input.callId,
      toolName: state.pendingConfirmation.name,
      content: JSON.stringify({ error: input.reason }),
      error: true,
    },
  );
  return {
    state: rejected.state,
    commands: [
      persistCommand(state.generationId, {
        type: 'confirmation.rejected',
        callId: input.callId,
        reason: input.reason,
      }),
      ...rejected.commands,
    ],
  };
}
