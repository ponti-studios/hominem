import { describe, expect, it } from 'vitest';

import { discoverSuites } from './discover';
import { asTheAppSends, score, withAppPrompt } from './models';
import { modelsDataScript } from './models-report';

const assistant = async () =>
  (await discoverSuites()).find((suite) => suite.name === 'chat-assistant')!;

describe('model comparison', () => {
  it('sends a model the reasoning effort and output cap the app does', async () => {
    const [provider] = asTheAppSends(await assistant(), 'meta/muse-ember-1.1').config
      .providers as Array<{ id: string; config: Record<string, unknown> }>;
    expect(provider).toEqual({
      id: 'openrouter:meta/muse-ember-1.1',
      config: {
        showThinking: false,
        max_tokens: 32_000,
        passthrough: { reasoning: { effort: 'low' } },
      },
    });
  });

  it('asks the questions with the app chat prompt', async () => {
    const [test] = withAppPrompt(await assistant()).config.tests as Array<{
      vars: { messages: Array<{ role: string; content: string }> };
    }>;
    expect(test!.vars.messages[0]!.content).toContain("You are Omiro's private assistant");
    expect(test!.vars.messages.map((message) => message.role)).toEqual(['system', 'user']);
  });

  it('adds up passes across benchmark rows', () => {
    const row = { arm: 'routed', usdPer1kTurns: 0 };
    expect(
      score([
        { ...row, runs: 4, passRate: 0.5 },
        { ...row, runs: 2, passRate: 1 },
      ]),
    ).toEqual({ passed: 4, total: 6 });
  });

  it('keeps a reply from closing the report script', () => {
    const script = modelsDataScript({
      judgeModel: 'judge',
      trials: 1,
      results: [],
      questions: [{ name: 'q', input: '</script><b>', criteria: [], answers: [] }],
    });
    expect(script).not.toContain('</script>');
    expect(script).toContain('\\u003c/script');
  });
});
