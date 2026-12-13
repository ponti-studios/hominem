import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  ChatGenerationHarness,
  multipleToolCallTurn,
  scriptedProvider,
  textTurn,
  type TestTool,
} from '../../testkit/chat-generation-harness';

const noInput = z.object({}).strict();

function tool(
  name: string,
  runs: string[],
  overrides: { readOnly?: boolean; standaloneWrite?: boolean } = {},
): TestTool {
  const readOnly = overrides.readOnly ?? true;
  return {
    definition: {
      name,
      title: name,
      description: `Runs ${name}.`,
      inputSchema: noInput,
      outputSchema: z.object({ ok: z.boolean() }).strict(),
      readOnly,
      scopes: [readOnly ? 'memory:read' : 'task:write'],
      resultCap: 1,
      ...(overrides.standaloneWrite ? { standaloneWrite: true } : {}),
    },
    execute: async () => {
      runs.push(name);
      return { ok: true };
    },
  };
}

const call = (name: string) =>
  multipleToolCallTurn([{ name, id: `call-${name}`, arguments: '{}' }]);

describe('which tools may run, and in what order', () => {
  let test: ChatGenerationHarness | undefined;
  afterEach(async () => {
    await test?.close();
    test = undefined;
  });

  it('refuses a write that no read came before', async () => {
    const runs: string[] = [];
    test = await ChatGenerationHarness.create({
      provider: scriptedProvider([call('create_thing'), textTurn('done')]),
    });
    test.tools.add(tool('create_thing', runs, { readOnly: false }));

    const result = await test.chat.start({ title: 'Blind write', message: 'Make a thing' });

    expect(result.clientState.phase).toBe('committed');
    expect(runs).toEqual([]);
    expect(JSON.stringify((await test.inspect(result.generationId)).toolEffects)).toContain(
      'requires a preceding read-only',
    );
  });

  it('lets a standalone write run without a read', async () => {
    const runs: string[] = [];
    test = await ChatGenerationHarness.create({
      provider: scriptedProvider([call('create_thing'), textTurn('done')]),
    });
    test.tools.add(tool('create_thing', runs, { readOnly: false, standaloneWrite: true }));

    const result = await test.chat.start({ title: 'Standalone write', message: 'Make a thing' });

    expect(result.clientState.phase).toBe('committed');
    expect(runs).toEqual(['create_thing']);
  });

  it('holds a dependent tool back until its prerequisite has run', async () => {
    const runs: string[] = [];
    test = await ChatGenerationHarness.create({
      provider: scriptedProvider([
        call('detail'), // too early: lookup has not run
        call('lookup'),
        call('detail'),
        textTurn('all done'),
      ]),
    });
    test.tools.add(tool('lookup', runs));
    test.tools.add(tool('detail', runs), { dependsOn: ['lookup'] });

    const result = await test.chat.start({ title: 'Ordering', message: 'Look then detail' });

    expect(result.clientState.phase).toBe('committed');
    expect(runs).toEqual(['lookup', 'detail']);
    expect(JSON.stringify((await test.inspect(result.generationId)).toolEffects)).toContain(
      'waiting for prerequisite tool(s): lookup',
    );
  });
});
