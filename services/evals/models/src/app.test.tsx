// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { ModelsData } from '../../lib/models';
import { shuffleAnswers } from './answers';
import { App } from './app';
import { rateOf } from './scorecard';

const data: ModelsData = {
  judgeModel: '<judge>',
  trials: 3,
  results: [
    {
      id: 'model-a',
      name: 'Model A',
      reply: { passed: 2, total: 3 },
      tools: { passed: 3, total: 3 },
      followUps: { passed: 1, total: 2 },
      actions: { passed: 0, total: 1 },
      toolP50Ms: 1250,
      usdPer1kToolTurns: 2.345,
      errors: 0,
    },
    {
      id: 'model-b',
      name: 'Model B',
      reply: { passed: 3, total: 3 },
      tools: { passed: 1, total: 3 },
      followUps: { passed: 2, total: 2 },
      actions: { passed: 1, total: 1 },
      toolP50Ms: null,
      usdPer1kToolTurns: 0.4,
      errors: 2,
    },
  ],
  questions: [
    {
      name: 'Saves a task',
      input: 'Remind me tomorrow',
      criteria: ['Mentions the date'],
      answers: [
        { model: 'model-a', text: 'Done </script><b>', pass: true, reason: 'Good' },
        { model: 'model-b', text: '', pass: false, reason: 'Missed the tool' },
      ],
    },
    {
      name: 'Answers a question',
      input: 'What is the balance?',
      criteria: ['Shows the balance'],
      answers: [
        { model: 'model-a', text: 'Second A', pass: false, reason: 'Wrong' },
        { model: 'model-b', text: 'Second B', pass: true, reason: 'Right' },
      ],
    },
  ],
};

afterEach(cleanup);

describe('models report app', () => {
  it('renders the scorecard with the best score highlighted', () => {
    render(<App data={data} />);
    const rows = within(screen.getByRole('table')).getAllByRole('row');

    expect(rows).toHaveLength(3);
    expect(within(rows[1]!).getByText('Model A')).toBeTruthy();
    expect(within(rows[1]!).getByText('1.3 s')).toBeTruthy();
    expect(within(rows[1]!).getByText('$2.35')).toBeTruthy();
    expect(within(rows[1]!).getByText('2/3').className).toContain('dim');
    expect(within(rows[2]!).getByText('3/3').className).toContain('best');
  });

  it('escapes the judge model and keeps replies as text', () => {
    const { container } = render(<App data={data} />);

    expect(screen.getByText(/Reply quality is graded by <judge> against a checklist/)).toBeTruthy();
    expect(screen.getByText('Done </script><b>')).toBeTruthy();
    expect(container.querySelector('b')).toBeNull();
  });

  it('switches questions, shows criteria, and toggles blind names and likes', () => {
    const { container } = render(<App data={data} />);
    expect(screen.getByText('Remind me tomorrow')).toBeTruthy();
    expect(screen.getByText('Mentions the date')).toBeTruthy();
    expect(screen.getByText('(empty reply)')).toBeTruthy();
    expect(screen.getByText('judge: pass')).toBeTruthy();

    const grid = container.querySelector<HTMLElement>('#grid')!;
    expect(within(grid).getByText('Model A')).toBeTruthy();
    const like = within(grid).getAllByRole('button', { name: 'like' })[0]!;
    fireEvent.click(like);
    expect(like.getAttribute('aria-pressed')).toBe('true');
    expect(like.textContent).toBe('liked');
    fireEvent.click(like);
    expect(like.getAttribute('aria-pressed')).toBe('false');
    expect(like.textContent).toBe('like');

    fireEvent.click(screen.getByRole('checkbox'));
    expect(within(grid).queryByText('Model A')).toBeNull();
    expect(within(grid).getByText('Answer A')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Answers a question' }));
    expect(screen.getByText('What is the balance?')).toBeTruthy();
    expect(screen.getByText('Shows the balance')).toBeTruthy();
    expect(screen.getByText('Second A')).toBeTruthy();
    expect(within(grid).getByText('Answer A')).toBeTruthy();
    expect(screen.getByText('judge: fail')).toBeTruthy();
  });

  it('renders an empty run without crashing', () => {
    const { container } = render(
      <App data={{ judgeModel: 'judge', trials: 1, results: [], questions: [] }} />,
    );
    expect(container.querySelector('#scores')).not.toBeNull();
    expect(container.querySelector('#tabs')).not.toBeNull();
    expect(container.querySelector('#grid')).not.toBeNull();
    expect(screen.getByText('No benchmark questions were recorded for this run.')).toBeTruthy();
  });

  it('computes pass rates and deterministic blind order', () => {
    expect(rateOf({ passed: 0, total: 0 })).toBe(0);
    expect(rateOf({ passed: 2, total: 4 })).toBe(0.5);
    const answers = data.questions[0]!.answers;
    const shuffled = shuffleAnswers(answers, 0);
    expect(shuffled).toHaveLength(answers.length);
    expect(shuffled).not.toBe(answers);
    expect(shuffleAnswers(answers, 0)).toEqual(shuffled);
    expect(new Set(shuffled.map((answer) => answer.model))).toEqual(
      new Set(answers.map((answer) => answer.model)),
    );
  });

  it('keeps the red and black theme in the stylesheet', () => {
    const css = readFileSync(resolve(process.cwd(), 'models/src/styles.css'), 'utf8');
    expect(css).toMatch(/--ground:\s*#0a0a0a/);
    expect(css).toMatch(/--red:\s*#dc1f3a/);
    expect(css).toContain('Anton');
    expect(css).toContain('IBM Plex Mono');
    expect(css).not.toContain('--primary');
  });
});
