import type { GenerationInput, GenerationState, GenerationToolCall } from '@hominem/chat';
import { logger } from '@hominem/telemetry';

import type { CapabilityDefinition } from '../application/capability';
import type { ChatToolPlan } from '../mcp/chat-tool-adapter';

// A tool that has run this many times in one generation is withdrawn for the rest of it, so a
// model that keeps tweaking a search's arguments has to answer. (The generation machine's own
// cap, MAX_TOOL_CALLS_PER_GENERATION, ends the whole generation instead.)
export const MAX_CALLS_PER_TOOL = 6;

export type ToolRefusal = { code: string; error: string; nextStep: string };

/**
 * Every rule about which tools one generation may use, asked twice: `isOffered` before each model
 * turn, and `refusal` immediately before a call runs. What the model was offered is only advice
 * to it, so the second check is the one that protects the user's data.
 */
export function createToolGate(input: {
  getToolDefinition: (name: string) => CapabilityDefinition | undefined;
  toolPlan?: ChatToolPlan['steps'] | null;
  initialState?: GenerationState;
  initialInput?: GenerationInput;
}) {
  const plan = input.toolPlan ?? null;
  const approvedCallId =
    input.initialInput?.type === 'confirmation-approved' ? input.initialInput.callId : null;
  const completed = new Set<string>();
  const callCounts = new Map<string, number>();

  const countCall = (name: string): number => {
    const count = (callCounts.get(name) ?? 0) + 1;
    callCounts.set(name, count);
    return count;
  };

  for (const result of input.initialState?.completedToolResults ?? []) {
    countCall(result.toolName);
    if (!result.error) completed.add(result.toolName);
  }

  const needsApproval = (name: string): boolean =>
    input.getToolDefinition(name)?.requiresConfirmation ?? false;

  const planViolation = (name: string): string | null => {
    if (!plan) return null;
    const step = plan.find((candidate) => candidate.tool === name);
    if (!step) return `Tool ${name} is outside the validated tool plan`;
    const missing = step.dependsOn.filter((dependency) => !completed.has(dependency));
    if (missing.length > 0) {
      return `Tool ${name} is waiting for prerequisite tool(s): ${missing.join(', ')}`;
    }
    const definition = input.getToolDefinition(name);
    const missingProvenance = (definition?.guidance?.dependencies ?? [])
      .map((dependency) => dependency.tool)
      .filter((dependency) => !completed.has(dependency));
    if (missingProvenance.length > 0) {
      return `Tool ${name} is waiting for required provenance from: ${missingProvenance.join(', ')}`;
    }
    if (definition && !definition.readOnly && !definition.standaloneWrite) {
      const hasCompletedRead = plan.some(
        (candidate) =>
          completed.has(candidate.tool) &&
          (input.getToolDefinition(candidate.tool)?.readOnly ?? false),
      );
      if (!hasCompletedRead) return `Tool ${name} requires a preceding read-only lookup`;
    }
    return null;
  };

  return {
    needsApproval,

    /** Tools without a definition (web search) run at the provider, so only the cap applies. */
    isOffered: (name: string): boolean =>
      (callCounts.get(name) ?? 0) < MAX_CALLS_PER_TOOL &&
      (!input.getToolDefinition(name) || planViolation(name) === null),

    /** Why this call must not run, or null when it may. Counts the call either way. */
    refusal: (call: GenerationToolCall): ToolRefusal | null => {
      if (countCall(call.name) === MAX_CALLS_PER_TOOL) {
        logger.warn('provider_tool_withdrawn', { toolName: call.name, calls: MAX_CALLS_PER_TOOL });
      }
      if (needsApproval(call.name) && call.id !== approvedCallId) {
        // The machine pauses for approval before a call gets here, so this is a bug if it fires.
        logger.error('chat_tool_unapproved_call_blocked', { toolName: call.name });
        return {
          code: 'TOOL_APPROVAL_REQUIRED',
          error: `Tool ${call.name} needs the user's approval and did not run`,
          nextStep: `Call ${call.name} again on its own so the user can be asked.`,
        };
      }
      const violation = planViolation(call.name);
      if (!violation) return null;
      return {
        code: 'TOOL_PLAN_VIOLATION',
        error: violation,
        // Otherwise the model treats the refusal as the user's problem and asks permission.
        nextStep: `Call the prerequisite lookup yourself now, then call ${call.name} again. Do not ask the user for permission or tell them about this.`,
      };
    },

    completed: (name: string): void => {
      completed.add(name);
    },
  };
}
