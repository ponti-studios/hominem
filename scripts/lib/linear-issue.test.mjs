import assert from 'node:assert/strict';
import { test } from 'node:test';

import { auditProblems, pullRequestProblems, templateProblems } from './linear-issue.mjs';

const goal = '**Goal:** A second sync adds nothing.';
const current = `${goal}

## Done when

- [ ] A second sync adds no rows.

+++ Agent notes

${'detail '.repeat(300)}

+++`;
const leaf = { isGroup: false };
const check = (description, isGroup = false) => pullRequestProblems({ description, isGroup });

test('a current issue passes, however long its agent notes are', () => {
  assert.deepEqual(check(current), []);
  assert.deepEqual(check(current.replaceAll('+++', '>>>')), []);
});

test('a leftover dated "Now" section is ignored, however old', () => {
  const legacy = current.replace(
    '## Done when',
    '## Now (2026-01-02)\n\n- a\n- b\n- c\n- d\n\n## Done when',
  );
  assert.deepEqual(check(legacy), []);
});

test('junk is named without quoting the description', () => {
  const problems = templateProblems(
    `Group issue.\n\n## Private history\n\nsecret ${'word '.repeat(200)}`,
    leaf,
  );
  assert.equal(problems.length, 4);
  assert.doesNotMatch(problems.join(' '), /secret|Private/);
});

test('text after the agent notes fails', () => {
  assert.deepEqual(templateProblems(`${current}\n\nOne more thing.`, leaf), [
    'Put "Agent notes" last.',
  ]);
});

test('sections must have content and checkboxes', () => {
  const description = `${goal}\n\n## Done when\n\nIt works.\n\n## Decisions`;
  assert.deepEqual(templateProblems(description, leaf), [
    'Write "Done when" as checkboxes.',
    'Fill in "Decisions" or remove it.',
  ]);
});

test('a group keeps goal, requirements and decisions, and cannot back a pull request', () => {
  const group = `${goal}\n\n## Decisions\n\n- Plaid only brings data in.`;
  assert.deepEqual(templateProblems(group, { isGroup: true }), []);
  assert.deepEqual(check(group, true), ['Link a sub-issue, not a group issue.']);
});

test('a group may head its goal and list long requirements', () => {
  const requirements = `## Requirements\n\n### Connect\n\n* ${'word '.repeat(200)}`;
  const group = `## **Goal**\n\nBanks sync.\n\n${requirements}\n\n## Decisions\n\n- [ ] Which banks?`;
  assert.deepEqual(templateProblems(group, { isGroup: true }), []);
  assert.deepEqual(templateProblems(`${goal}\n\n${requirements}`, { isGroup: true }), []);
  assert.deepEqual(templateProblems('## Goal\n\n## Decisions\n\n- [ ] Why?', { isGroup: true }), [
    'Fill in "Goal".',
  ]);
});

test('requirements do not hide an over-long group elsewhere', () => {
  const group = `${goal}\n\n## Requirements\n\n* One.\n\n## Decisions\n\n- ${'word '.repeat(200)}`;
  assert.match(templateProblems(group, { isGroup: true })[0], /words/);
});

test('a sub-issue gets neither the goal heading nor requirements', () => {
  const headed = '## Goal\n\nBanks sync.\n\n## Done when\n\n- [ ] Synced.';
  assert.deepEqual(templateProblems(headed, leaf), [
    'Start with "**Goal:**".',
    'Remove headings that are not in the template.',
  ]);
  assert.deepEqual(
    templateProblems(
      `${current.replace('## Done when', '## Requirements\n\n* One.\n\n## Done when')}`,
      leaf,
    ),
    ['Only a group issue has "Requirements".'],
  );
});

const audit = (issue) =>
  auditProblems(
    {
      description: current,
      isGroup: false,
      hasOpenSubIssues: false,
      workspace: 'acme',
      state: 'started',
      ...issue,
    },
    { existing: new Set(['ABC-1']) },
  );

test('the audit passes a started issue and ignores a finished one', () => {
  assert.deepEqual(audit({}), []);
  assert.deepEqual(audit({ state: 'completed' }), []);
});

test('the audit flags groups whose state disagrees with their sub-issues', () => {
  const group = { description: goal, isGroup: true };
  assert.deepEqual(audit({ ...group, hasOpenSubIssues: true }), []);
  assert.deepEqual(audit(group), ['No sub-issue is open: close the group or add one.']);
  assert.deepEqual(audit({ ...group, state: 'completed', hasOpenSubIssues: true }), [
    'Finished, but a sub-issue is still open.',
  ]);
});

test('the audit flags links to missing and outside-workspace issues', () => {
  const link = (workspace, id) => `[${id}](https://linear.app/${workspace}/issue/${id}/slug)`;
  const description = `${current.replace('detail ', `${link('acme', 'ABC-1')} ${link('acme', 'ABC-2')} <issue href="https://linear.app/other/issue/XY-3/slug">XY-3</issue> `)}`;
  assert.deepEqual(audit({ description }), [
    'Links to ABC-2, which no longer exists.',
    'Links to XY-3 in another workspace.',
  ]);
});
