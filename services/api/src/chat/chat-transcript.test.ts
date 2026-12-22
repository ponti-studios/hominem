import type { ChatMessageSnapshot, GenerationHistoryEventPayload } from '@hominem/chat';
import { describe, expect, it } from 'vitest';

import { toModelHistory } from './chat-transcript';

const message = (id: string, role: 'user' | 'assistant', content: string): ChatMessageSnapshot => ({
  id,
  chatId: 'chat-1',
  userId: 'user-1',
  role,
  content,
  files: null,
  toolCalls: null,
  reasoning: null,
  parentMessageId: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

function lookup(id: string, content: string, error = false): GenerationHistoryEventPayload[] {
  return [
    {
      type: 'tool.requested',
      call: { id, name: 'task_list', arguments: '{}', iteration: 0, turnId: 'turn-1' },
    },
    {
      type: error ? 'tool.failed' : 'tool.completed',
      result: { callId: id, toolName: 'task_list', content, error },
    },
  ];
}

const toolContents = (history: ReturnType<typeof toModelHistory>) =>
  history.flatMap((entry) => (entry.role === 'tool' ? [entry.content] : []));

describe('toModelHistory', () => {
  it('puts each lookup and its result before the reply that used it', () => {
    const history = [message('u1', 'user', 'My tasks?'), message('a1', 'assistant', 'Just one.')];

    expect(toModelHistory(history, new Map([['a1', lookup('call-1', '{"tasks":1}')]]))).toEqual([
      { role: 'user', content: 'My tasks?' },
      {
        role: 'assistant',
        content: null,
        toolCalls: [
          { id: 'call-1', type: 'function', function: { name: 'task_list', arguments: '{}' } },
        ],
      },
      { role: 'tool', toolCallId: 'call-1', content: '{"tasks":1}' },
      { role: 'assistant', content: 'Just one.' },
    ]);
  });

  it('leaves out a failed lookup but keeps a refused action', () => {
    const refused: GenerationHistoryEventPayload[] = [
      {
        type: 'confirmation.required',
        call: { id: 'call-2', name: 'task_delete', arguments: '{}', iteration: 1, turnId: 't2' },
      },
      {
        type: 'tool.failed',
        result: { callId: 'call-2', toolName: 'task_delete', content: 'refused', error: true },
      },
    ];
    const events = [...lookup('call-1', 'bad arguments', true), ...refused];

    expect(
      toolContents(toModelHistory([message('a1', 'assistant', 'Ok')], new Map([['a1', events]]))),
    ).toEqual(['refused']);
  });

  it('shortens a huge result and drops the oldest ones once the budget is spent', () => {
    const ids = ['a1', 'a2', 'a3', 'a4', 'a5'];
    const history = ids.map((id) => message(id, 'assistant', id));
    const events = new Map(ids.map((id) => [id, lookup(`call-${id}`, id.repeat(10_000))]));

    const contents = toolContents(toModelHistory(history, events));

    expect(contents.map((content) => String(content).slice(0, 2))).toEqual(['a3', 'a4', 'a5']);
    expect(contents.every((content) => String(content).includes('[shortened'))).toBe(true);
  });
});
