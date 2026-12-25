import type { ChatFunctionTool } from '@hominem/ai';
import { LOCATION_TOOL_NAME } from '@hominem/chat';
import * as z from 'zod';

import type { CapabilityDefinition } from '../application/capability';
import type { ChatToolPlan } from '../mcp/chat-tool-adapter';
import type { ChatToolRuntime } from './chat-generation-types';

const inputSchema = z.object({});

// Not in the tool registry: only the phone can answer it, so MCP clients must not see it.
// `requiresConfirmation` is what pauses the reply until the phone sends the city back.
const definition: CapabilityDefinition = {
  name: LOCATION_TOOL_NAME,
  title: 'Get current location',
  description:
    'Get the city the user is in right now. Call it when the answer depends on where they are, such as sunrise, weather or places nearby, and they have not said where. Do this instead of asking them for their city. If they decline, ask them which city.',
  inputSchema,
  outputSchema: z.object({ location: z.string() }),
  readOnly: true,
  scopes: [],
  resultCap: 1,
  requiresConfirmation: true,
};

export const locationTool: ChatFunctionTool = {
  type: 'function',
  function: {
    name: definition.name,
    description: definition.description,
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
};

export function withLocationTool(plan: ChatToolPlan): ChatToolPlan {
  return {
    ...plan,
    tools: [...plan.tools, locationTool],
    steps: [
      ...plan.steps,
      { tool: definition.name, purpose: definition.description, dependsOn: [] },
    ],
  };
}

export function withLocationRuntime(base: ChatToolRuntime, location?: string): ChatToolRuntime {
  return {
    getToolDefinition: (name) =>
      name === LOCATION_TOOL_NAME ? definition : base.getToolDefinition(name),
    callTool: async (userId, name, input, options) => {
      if (name !== LOCATION_TOOL_NAME) return base.callTool(userId, name, input, options);
      if (!location) throw new Error('The phone did not send a location');
      const output = { location };
      return {
        content: [{ type: 'text', text: JSON.stringify(output) }],
        structuredContent: output,
      };
    },
  };
}
