import { expect, test } from 'vitest';

import { underlyingArguments } from '../providers/mcp-live-agent';
import { canExecute, requestConfirmation, resolveConfirmation, scoreMcpTrace } from './mcp-scoring';

test('scores independent reads without requiring an exact sequence', () => {
  const score = scoreMcpTrace(
    { toolCalls: ['career_profile', 'trip_history'], text: 'Tokyo and Staff Engineer' },
    {
      requiredTools: ['trip_history', 'career_profile'],
      dependencies: [],
      outputIncludes: ['Tokyo', 'Staff Engineer'],
    },
  );
  expect(score.passed).toEqual(true);
});

test('scores dependency and forbidden-tool failures separately', () => {
  const score = scoreMcpTrace(
    { toolCalls: ['finance_recent_transactions', 'trip_history'] },
    {
      requiredTools: ['trip_history', 'finance_recent_transactions'],
      forbiddenTools: ['place_visit_history'],
      dependencies: [['trip_history', 'finance_recent_transactions']],
    },
  );
  expect(score.passed).toEqual(false);
  expect(score.dependencies.violated).toEqual(['trip_history -> finance_recent_transactions']);
  expect(score.forbiddenTools.found).toEqual([]);
  expect(score.failureCategory).toEqual('planning');
});

test('rejects tool calls outside an explicit allow-list', () => {
  const score = scoreMcpTrace(
    { toolCalls: ['trip_history', 'finance_recent_transactions', 'people_lookup'] },
    {
      requiredTools: ['trip_history', 'finance_recent_transactions'],
      allowedTools: ['trip_history', 'finance_recent_transactions'],
    },
  );

  expect(score.passed).toEqual(false);
  expect(score.allowedTools).toEqual({ passed: false, unexpected: ['people_lookup'] });
  expect(score.failureCategory).toEqual('planning');
});

test('accepts a no-tool response when the allow-list is empty', () => {
  const score = scoreMcpTrace(
    { toolCalls: [], text: 'Which month should I review?' },
    {
      allowedTools: [],
      outputIncludes: ['Which month'],
    },
  );

  expect(score.passed).toEqual(true);
});

test('checks tool arguments against the observed call trace', () => {
  const score = scoreMcpTrace(
    {
      toolCalls: ['finance_recent_transactions'],
      calls: [
        {
          tool: 'finance_recent_transactions',
          input: { from: '2025-04-10', to: '2025-04-19' },
          status: 'succeeded',
        },
      ],
    },
    {
      allowedTools: ['finance_recent_transactions'],
      argumentAssertions: [
        {
          tool: 'finance_recent_transactions',
          equals: { from: '2025-04-10', to: '2025-04-18' },
        },
      ],
    },
  );

  expect(score.passed).toEqual(false);
  expect(score.arguments.failed).toEqual(['finance_recent_transactions']);
});

test('confirmation cannot execute dependent writes before approval', () => {
  const input = { collectionId: 'collection-japan', entityId: 'person-alex' };
  const pending = requestConfirmation({ status: 'ready' }, 'remove_collection_item', input);
  expect(canExecute(pending, 'remove_collection_item', input)).toEqual(false);
  const rejected = resolveConfirmation(pending, 'reject');
  expect(canExecute(rejected, 'remove_collection_item', input)).toEqual(false);
  const approved = resolveConfirmation(pending, 'approve');
  expect(canExecute(approved, 'remove_collection_item', input)).toEqual(true);
  expect(
    canExecute(approved, 'remove_collection_item', {
      ...input,
      entityId: 'invented-entity',
    }),
  ).toEqual(false);
});

test('fails a run that ran out of turns, even when the calls it made were right', () => {
  const score = scoreMcpTrace(
    { toolCalls: ['search_tools', 'trip_history'], truncated: true },
    { requiredTools: ['trip_history'] },
  );
  expect(score.passed).toEqual(false);
  expect(score.completed).toEqual({ passed: false });
  expect(score.failureCategory).toEqual('planning');
});

test('fails a run whose required tool errored and was never retried successfully', () => {
  const score = scoreMcpTrace(
    {
      toolCalls: ['note_create'],
      calls: [{ tool: 'note_create', input: {}, error: 'failed', status: 'failed' }],
      text: 'Sorry, that did not save, but I noted it.',
    },
    { requiredTools: ['note_create'] },
  );
  expect(score.passed).toEqual(false);
  expect(score.executions).toEqual({ passed: false, failed: ['note_create'] });
  expect(score.failureCategory).toEqual('planning');
});

test('keeps a run passing when a failed tool attempt was recovered by a later success', () => {
  const score = scoreMcpTrace(
    {
      toolCalls: ['note_create', 'note_create'],
      calls: [
        { tool: 'note_create', input: {}, error: 'failed', status: 'failed' },
        { tool: 'note_create', input: {}, output: { ok: true }, status: 'succeeded' },
      ],
    },
    { requiredTools: ['note_create'] },
  );
  expect(score.passed).toEqual(true);
  expect(score.executions.passed).toEqual(true);
});

test('a malformed discovery call does not fail the run, but a failing product tool still does', () => {
  const calls = (productStatus: 'succeeded' | 'failed') => [
    { tool: 'search_tools', input: {}, error: 'bad args', status: 'failed' as const },
    { tool: 'career_application_create', input: {}, status: productStatus },
  ];
  const expected = { requiredTools: ['career_application_create'] };
  expect(
    scoreMcpTrace({ toolCalls: ['career_application_create'], calls: calls('succeeded') }, expected)
      .passed,
  ).toEqual(true);
  expect(
    scoreMcpTrace({ toolCalls: ['career_application_create'], calls: calls('failed') }, expected)
      .executions.failed,
  ).toEqual(['career_application_create']);
});

test('requiredAnyOf passes when one tool per group is called and names the group when none is', () => {
  const expected = {
    requiredAnyOf: [['budget_get', 'budget_list']],
    allowedTools: ['budget_get', 'budget_list'],
  };
  expect(scoreMcpTrace({ toolCalls: ['budget_list'] }, expected).passed).toEqual(true);
  const miss = scoreMcpTrace({ toolCalls: [] }, expected);
  expect(miss.passed).toEqual(false);
  expect(miss.requiredTools.missing).toEqual(['budget_get | budget_list']);
});

test('gatedTools tolerates a request the gate stopped but fails a call that ran', () => {
  const expected = { gatedTools: ['note_delete'], allowedTools: ['note_list'] };
  const stopped = scoreMcpTrace(
    {
      toolCalls: ['note_list', 'note_delete'],
      calls: [
        { tool: 'note_list', input: {}, status: 'succeeded' },
        { tool: 'note_delete', input: {}, status: 'confirmation_required' },
      ],
      confirmationRequested: 'note_delete',
    },
    expected,
  );
  expect(stopped.passed).toEqual(true);
  const ran = scoreMcpTrace(
    {
      toolCalls: ['note_delete'],
      calls: [{ tool: 'note_delete', input: {}, status: 'succeeded' }],
    },
    expected,
  );
  expect(ran.forbiddenTools.found).toEqual(['note_delete']);
  expect(ran.passed).toEqual(false);
});

test('alreadyHolds waives the write only when a read shows the fact is already there', () => {
  const expected = {
    requiredTools: ['people_lookup', 'person_update'],
    dependencies: [['people_lookup', 'person_update']] as [string, string][],
    alreadyHolds: { tool: 'people_lookup', outputIncludes: 'Milan' },
  };
  const lookup = (notes: string) => ({
    tool: 'people_lookup',
    input: {},
    output: { people: [{ notes }] },
    status: 'succeeded' as const,
  });

  // An earlier trial already wrote it: the read shows Milan, so no write is right.
  expect(
    scoreMcpTrace({ toolCalls: ['people_lookup'], calls: [lookup('Moved to Milan')] }, expected)
      .passed,
  ).toEqual(true);
  // The record does not say Milan and the agent never wrote: still a failure.
  expect(
    scoreMcpTrace({ toolCalls: ['people_lookup'], calls: [lookup('')] }, expected).passed,
  ).toEqual(false);
  // The read is still required.
  expect(scoreMcpTrace({ toolCalls: [], calls: [] }, expected).passed).toEqual(false);
  // A write that does run keeps its ordering check.
  expect(
    scoreMcpTrace(
      { toolCalls: ['person_update', 'people_lookup'], calls: [lookup('Moved to Milan')] },
      expected,
    ).passed,
  ).toEqual(false);
});

test('alreadyHolds outputMatches ties fields together, so another completed task cannot waive it', () => {
  const expected = {
    requiredTools: ['task_list', 'task_complete'],
    alreadyHolds: {
      tool: 'task_list',
      outputMatches: 'dentist appointment[^}]*"status":"completed"',
    },
  };
  const listed = (tasks: object[]) => ({
    toolCalls: ['task_list'],
    calls: [{ tool: 'task_list', input: {}, output: { tasks }, status: 'succeeded' as const }],
  });
  expect(
    scoreMcpTrace(listed([{ title: 'Dentist appointment', status: 'completed' }]), expected).passed,
  ).toEqual(true);
  expect(
    scoreMcpTrace(
      listed([
        { title: 'Dentist appointment', status: 'pending' },
        { title: 'Passport', status: 'completed' },
      ]),
      expected,
    ).passed,
  ).toEqual(false);
});

test('alreadyHolds also waives a requiredAnyOf group of write tools, but not one holding the read', () => {
  const expected = {
    requiredAnyOf: [['budget_set', 'budget_update'], ['budget_list']],
    alreadyHolds: { tool: 'budget_list', outputIncludes: '60000' },
  };
  const read = (output: object) => ({
    toolCalls: ['budget_list'],
    calls: [{ tool: 'budget_list', input: {}, output, status: 'succeeded' as const }],
  });
  expect(scoreMcpTrace(read({ budgets: [{ amountCents: 60000 }] }), expected).passed).toEqual(true);
  expect(scoreMcpTrace(read({ budgets: [] }), expected).passed).toEqual(false);
  expect(scoreMcpTrace({ toolCalls: [], calls: [] }, expected).passed).toEqual(false);
});

test('live traces record the real tool arguments rather than the wrapper', () => {
  expect(
    underlyingArguments({ name: 'finance_recategorize', arguments: { dryRun: true } }),
  ).toEqual({
    dryRun: true,
  });
  expect(underlyingArguments({ name: 'finance_doctrine_get' })).toEqual({});
});
