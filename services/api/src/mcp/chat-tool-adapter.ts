import {
  type AIUsageMetrics,
  type ChatFunctionTool,
  type ChatMessages,
  convertSchemaToJsonSchema,
  createStructuredChatCompletion,
  getModelCapabilityProfile,
  getReasoningConfig,
} from '@hominem/ai';
import { ChatHttpClientError } from '@hominem/chat/server';
import { logger } from '@hominem/telemetry';

import type { CapabilityDefinition } from '../application/capability';
import { chatToolName } from '../chat/chat-tool-name';
import {
  CORE_CAPABILITIES,
  keywordRoute,
  latestUserText,
  ROUTING_PROMPT,
  ROUTING_REQUEST,
} from './chat-routing';
import { ensureMcpToolsRegistered } from './register-tools';
import { describeCapability, type ChatToolPlanStep } from './tool-planner';
import { type ChatCapability, getToolCapabilities, listTools } from './tool-registry';

export type ChatToolPlan = {
  capabilities: ChatCapability[];
  requiresLookup: boolean;
  tools: ChatFunctionTool[];
  steps: ChatToolPlanStep[];
  usage: AIUsageMetrics | null;
  requiresWebSearch?: boolean;
};

type ChatFunctionToolDefinition = Extract<ChatFunctionTool, { function: unknown }>;
const WEB_SEARCH_TOOL: ChatFunctionTool = {
  type: 'openrouter:web_search',
  parameters: {
    engine: 'exa',
    maxResults: 5,
    maxTotalResults: 5,
  },
};

function selectCoreDefinitions(
  definitions: readonly CapabilityDefinition[],
): CapabilityDefinition[] {
  return definitions.filter((definition) =>
    getToolCapabilities(definition).some((capability) => CORE_CAPABILITIES.includes(capability)),
  );
}

// Appends steps for `extra` tools that the plan does not already schedule.
function withSteps(
  steps: ChatToolPlanStep[],
  extra: readonly CapabilityDefinition[],
): ChatToolPlanStep[] {
  const scheduled = new Set(steps.map((step) => step.tool));
  return [
    ...steps,
    ...fallbackSteps(extra.filter((definition) => !scheduled.has(definition.name))),
  ];
}

function toChatTool(tool: CapabilityDefinition): ChatFunctionToolDefinition {
  return {
    type: 'function',
    function: {
      name: tool.name,
      description: describeCapability(tool),
      parameters: convertSchemaToJsonSchema(tool.chatInputSchema ?? tool.inputSchema),
    },
  };
}

// The model-facing form of every tool, by name; rebuilt only when the registry changes.
let chatToolProjection: {
  definitions: readonly CapabilityDefinition[];
  byName: ReadonlyMap<string, ChatFunctionToolDefinition>;
} | null = null;

function getChatToolProjection(
  definitions: readonly CapabilityDefinition[],
): ReadonlyMap<string, ChatFunctionToolDefinition> {
  if (chatToolProjection?.definitions !== definitions) {
    const byName = new Map(
      definitions.map((definition) => [definition.name, toChatTool(definition)]),
    );
    chatToolProjection = { definitions, byName };
  }
  return chatToolProjection.byName;
}

function fallbackSteps(definitions: readonly CapabilityDefinition[]): ChatToolPlanStep[] {
  return definitions.map((definition) => ({
    tool: definition.name,
    purpose: definition.guidance?.whenToUse ?? definition.description,
    dependsOn: definition.guidance?.dependencies?.map((dependency) => dependency.tool) ?? [],
  }));
}

// The engine's rule before any tool has run: one that needs an earlier result is not offered.
function availableAtStart(definition: CapabilityDefinition): boolean {
  if (definition.guidance?.dependencies?.length) return false;
  return definition.readOnly || definition.standaloneWrite === true;
}

/**
 * The tools a turn that needs only everyday capabilities starts with, for a reply begun before
 * the router has answered.
 */
export async function everydayChatTools(): Promise<ChatFunctionTool[]> {
  await ensureMcpToolsRegistered();
  const definitions = listTools();
  const projected = getChatToolProjection(definitions);
  return selectCoreDefinitions(definitions)
    .filter(availableAtStart)
    .map((definition) => projected.get(definition.name)!);
}

/** A plan's tools as the first model turn will be offered them. */
export function toolsAtStart(tools: ChatFunctionTool[]): ChatFunctionTool[] {
  const definitions = new Map(listTools().map((definition) => [definition.name, definition]));
  return tools.filter((tool) => {
    const definition = definitions.get(chatToolName(tool));
    return !definition || availableAtStart(definition);
  });
}

export async function planChatTools(input: {
  model: string;
  messages: ChatMessages[];
}): Promise<ChatToolPlan> {
  await ensureMcpToolsRegistered();
  const definitions = listTools();
  const projected = getChatToolProjection(definitions);
  const coreDefinitions = selectCoreDefinitions(definitions);
  const coreDefinitionSet = new Set(coreDefinitions);
  const toolsFor = (selected: readonly CapabilityDefinition[]) =>
    selected.map((definition) => projected.get(definition.name)!);
  if (!getModelCapabilityProfile(input.model).structuredPlanning) {
    const route = keywordRoute(latestUserText(input.messages));
    const capabilities = new Set<ChatCapability>(route.capabilities);
    const selectedDefinitions = definitions.filter(
      (definition) =>
        coreDefinitionSet.has(definition) ||
        getToolCapabilities(definition).some((capability) => capabilities.has(capability)),
    );
    const tools: ChatFunctionTool[] = toolsFor(selectedDefinitions);
    const { requiresWebSearch } = route;
    if (requiresWebSearch) tools.push(WEB_SEARCH_TOOL);
    logger.info('chat_tool_plan', {
      model: input.model,
      capabilities: [...capabilities],
      requiresLookup: capabilities.size > 0,
      candidateTools: selectedDefinitions.map((definition) => definition.name),
      router: 'keyword-fallback-for-muse-structured-output-compatibility',
    });
    return {
      capabilities: [...capabilities],
      requiresLookup: capabilities.size > 0,
      tools,
      steps: fallbackSteps(selectedDefinitions),
      usage: null,
      requiresWebSearch,
    };
  }

  const latestUserMessage = [...input.messages]
    .reverse()
    .find((message) => message.role === 'user');
  const { output: capabilityOutput, usage: capabilityUsage } = await createStructuredChatCompletion(
    {
      ...ROUTING_REQUEST,
      model: input.model,
      messages: [
        { role: 'system', content: ROUTING_PROMPT },
        ...(latestUserMessage ? [latestUserMessage] : []),
      ],
      reasoning: getReasoningConfig(input.model) ?? null,
    },
  );
  const capabilities: ChatCapability[] = [...new Set(capabilityOutput.capabilities)];
  const selectedCapabilities = new Set(capabilities);
  const candidateDefinitions = definitions.filter((definition) =>
    getToolCapabilities(definition).some((capability) => selectedCapabilities.has(capability)),
  );
  if (capabilityOutput.requiresLookup && candidateDefinitions.length === 0) {
    const latestContent =
      typeof latestUserMessage?.content === 'string' ? latestUserMessage.content.toLowerCase() : '';
    const calendarRequest = /\b(calendar|event|schedule)\b/.test(latestContent);
    logger.warn('chat_tool_plan_unavailable', {
      operation: 'chat.tool_plan',
      failureType: 'chat.tool_plan.unavailable',
      errorCategory: 'unsupported_capability',
      model: input.model,
      capabilities,
      requiresLookup: true,
      candidateToolCount: 0,
      reason: calendarRequest ? 'calendar_capability_unavailable' : 'no_eligible_private_tool',
    });
    throw new ChatHttpClientError({
      code: 'UNSUPPORTED_CAPABILITY',
      message: calendarRequest
        ? 'I can search the web, but I cannot add calendar events from this chat yet.'
        : 'I cannot complete that personal-data request from this chat yet.',
    });
  }
  if (!capabilityOutput.requiresLookup) {
    const coreTools = toolsFor(coreDefinitions);
    return {
      capabilities,
      requiresLookup: false,
      tools: capabilityOutput.requiresWebSearch ? [...coreTools, WEB_SEARCH_TOOL] : coreTools,
      steps: fallbackSteps(coreDefinitions),
      usage: capabilityUsage,
      requiresWebSearch: capabilityOutput.requiresWebSearch,
    };
  }

  // Ordering rules come from each tool's own definition, and the engine enforces them as the
  // model calls tools, so no second model call is needed to plan them.
  const plannedSteps = withSteps(fallbackSteps(candidateDefinitions), coreDefinitions);
  const selectedTools: ChatFunctionTool[] = plannedSteps.flatMap((step) => {
    const tool = projected.get(step.tool);
    return tool ? [tool] : [];
  });
  if (capabilityOutput.requiresWebSearch) selectedTools.push(WEB_SEARCH_TOOL);
  logger.info('chat_tool_plan', {
    model: input.model,
    capabilities,
    requiresLookup: true,
    candidateTools: selectedTools.map(chatToolName),
    stepCount: plannedSteps.length,
  });
  return {
    capabilities,
    requiresLookup: true,
    tools: selectedTools,
    steps: plannedSteps,
    usage: capabilityUsage,
    requiresWebSearch: capabilityOutput.requiresWebSearch,
  };
}
