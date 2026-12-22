import { createGenerationState } from '@hominem/chat/server';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import type { CapabilityDefinition } from '../application/capability';
import { createToolGate, MAX_CALLS_PER_TOOL } from './tool-gate';

function definition(
  name: string,
  overrides: Partial<CapabilityDefinition> = {},
): CapabilityDefinition {
  return {
    name,
    title: name,
    description: name,
    inputSchema: z.strictObject({}),
    outputSchema: z.strictObject({}),
    readOnly: true,
    scopes: ['task:read'],
    resultCap: 1,
    ...overrides,
  };
}

const definitions = new Map(
  [
    definition('task_list'),
    definition('task_delete', { readOnly: false, requiresConfirmation: true }),
  ].map((entry) => [entry.name, entry]),
);
const getToolDefinition = (name: string) => definitions.get(name);
const call = (name: string, id = `call-${name}`) => ({
  id,
  name,
  arguments: '{}',
  iteration: 0,
  turnId: 'turn-1',
});

describe('createToolGate', () => {
  it('refuses a call that needs approval until that exact call is approved', () => {
    expect(createToolGate({ getToolDefinition }).refusal(call('task_delete'))?.code).toBe(
      'TOOL_APPROVAL_REQUIRED',
    );

    const approved = createToolGate({
      getToolDefinition,
      initialInput: { type: 'confirmation-approved', callId: 'call-1' },
    });
    expect(approved.refusal(call('task_delete', 'call-1'))).toBeNull();
    expect(approved.refusal(call('task_delete', 'call-2'))?.code).toBe('TOOL_APPROVAL_REQUIRED');
  });

  it('does not treat a rejection as an approval', () => {
    const gate = createToolGate({
      getToolDefinition,
      initialInput: { type: 'confirmation-rejected', callId: 'call-1', reason: 'no' },
    });
    expect(gate.refusal(call('task_delete', 'call-1'))?.code).toBe('TOOL_APPROVAL_REQUIRED');
  });

  it('stops offering a tool once it has run its limit, counting calls from before a pause', () => {
    const gate = createToolGate({
      getToolDefinition,
      initialState: {
        ...createGenerationState('generation-1'),
        completedToolResults: [
          { callId: 'earlier', toolName: 'task_list', content: '{}', error: false },
        ],
      },
    });
    for (let count = 2; count <= MAX_CALLS_PER_TOOL; count++) {
      expect(gate.isOffered('task_list')).toBe(true);
      gate.refusal(call('task_list'));
    }
    expect(gate.isOffered('task_list')).toBe(false);
    expect(gate.isOffered('task_delete')).toBe(true);
  });
});
