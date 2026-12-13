import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  ChatGenerationHarness,
  multipleToolCallTurn,
  scriptedProvider,
  textTurn,
  type TestTool,
} from '../../testkit/chat-generation-harness';
import { MAX_CALLS_PER_TOOL } from '../chat-generation-provider';

const inputSchema = z.object({}).strict();

function lookupTool(onRun: () => void): TestTool {
  return {
    definition: {
      name: 'lookup',
      title: 'Lookup',
      description: 'Looks something up.',
      inputSchema,
      outputSchema: z.object({ found: z.boolean() }).strict(),
      readOnly: true,
      scopes: ['memory:read'],
      resultCap: 1,
    },
    execute: async () => {
      onRun();
      return { found: true };
    },
  };
}

describe('tool limits', () => {
  let test: ChatGenerationHarness | undefined;
  afterEach(async () => {
    await test?.close();
    test = undefined;
  });

  it('blocks a tool the model asks for that the plan never offered', async () => {
    let ran = 0;
    const provider = scriptedProvider([
      multipleToolCallTurn([{ name: 'write', id: 'call-write', arguments: '{}' }]),
      textTurn('blocked'),
    ]);
    test = await ChatGenerationHarness.create({ provider });
    test.tools.add(lookupTool(() => (ran += 1)));

    const result = await test.chat.start({ title: 'Outside the plan', message: 'Do it' });

    expect(result.clientState.phase).toBe('committed');
    expect(result.clientState.text).toBe('blocked');
    expect(ran).toBe(0);
    const { toolEffects } = await test.inspect(result.generationId);
    expect(JSON.stringify(toolEffects)).toContain('TOOL_PLAN_VIOLATION');
  });

  it('withdraws a tool the model keeps calling, so it has to answer', async () => {
    const loop = multipleToolCallTurn([{ name: 'lookup', id: 'call-loop', arguments: '{}' }]);
    const provider = scriptedProvider([
      ...Array.from({ length: MAX_CALLS_PER_TOOL + 5 }, () => loop),
      textTurn('Here is my answer.'),
    ]);
    test = await ChatGenerationHarness.create({ provider });
    test.tools.add(lookupTool(() => undefined));

    const result = await test.chat.start({ title: 'Loop', message: 'Loop forever' });

    expect(result.clientState.phase).toBe('committed');
    expect(result.clientState.text).toBe('Here is my answer.');
    // The tool is offered on every turn until it has been called its limit, then withdrawn.
    expect(
      provider.offered.slice(0, MAX_CALLS_PER_TOOL).every((names) => names.includes('lookup')),
    ).toBe(true);
    expect(provider.offered[MAX_CALLS_PER_TOOL]).not.toContain('lookup');
  });
});
