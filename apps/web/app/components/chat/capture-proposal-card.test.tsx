import { HonoProvider } from '@hominem/rpc/react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter } from 'react-router';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { ReplyBlocks } from './reply-blocks';

const captureId = '00000000-0000-4000-8000-000000000010';
const commitRequests: unknown[] = [];
const stateRequests: string[] = [];

const proposal = {
  tasks: [
    {
      title: 'Call the dentist',
      description: 'Book a check-up',
      priority: 'high',
      dueAt: '2026-12-25T20:00:00.000Z',
    },
    { title: 'Email Sam' },
  ],
  notes: [{ title: 'Parking', content: 'Level 3, bay 14' }],
  question: 'Which Sam do you mean?',
};

const captureBlock = {
  id: 'call-capture',
  type: 'capture',
  version: 1,
  source: { toolCallId: 'call-capture' },
  fallback: 'Brain dump: 2 tasks and 1 note ready to review.',
  data: {
    captureId,
    title: 'Brain dump',
    question: proposal.question,
    tasks: [
      {
        id: 'task-1',
        title: 'Call the dentist',
        description: 'Book a check-up',
        priority: 'high',
        dueAt: '2026-12-25T20:00:00.000Z',
      },
      { id: 'task-2', title: 'Email Sam' },
    ],
    notes: [{ id: 'note-1', title: 'Parking', content: 'Level 3, bay 14' }],
  },
};

const savedState = {
  captureId,
  status: 'saved' as const,
  proposal,
  result: {
    tasks: [
      { id: '00000000-0000-4000-8000-000000000001', title: 'Call the dentist' },
      { id: '00000000-0000-4000-8000-000000000002', title: 'Email Sam' },
    ],
    notes: [
      {
        id: '00000000-0000-4000-8000-000000000003',
        title: 'Parking',
        content: 'Level 3, bay 14',
      },
    ],
  },
};

const server = setupServer(
  http.get('https://api.test/api/capture/:captureId', ({ params }) => {
    stateRequests.push(String(params.captureId));
    return HttpResponse.json({
      captureId,
      status: 'draft',
      proposal,
      result: null,
    });
  }),
  http.post('https://api.test/api/capture/commit', async ({ request }) => {
    const body = await request.json();
    commitRequests.push(body);
    return HttpResponse.json(
      {
        tasks: [
          { id: '00000000-0000-4000-8000-000000000001', title: 'Call the dentist' },
          { id: '00000000-0000-4000-8000-000000000002', title: 'Email Sam' },
        ],
        notes: [],
      },
      { status: 201 },
    );
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
  commitRequests.length = 0;
  stateRequests.length = 0;
});
afterAll(() => server.close());

function renderBlock() {
  return render(
    <MemoryRouter>
      <HonoProvider config={{ baseUrl: 'https://api.test' }}>
        <ReplyBlocks blocks={[captureBlock]} />
      </HonoProvider>
    </MemoryRouter>,
  );
}

describe('CaptureProposalCard', () => {
  it('shows the proposal, saves only selected items, and turns into a receipt', async () => {
    renderBlock();

    expect(screen.getByRole('heading', { name: 'Brain dump' })).toBeDefined();
    expect(screen.getByText('2 tasks · 1 note')).toBeDefined();
    expect(screen.getByText('Which Sam do you mean?')).toBeDefined();
    expect(screen.getByRole('checkbox', { name: 'Include task Call the dentist' })).toBeDefined();
    expect(screen.getByRole('checkbox', { name: 'Include note Parking' })).toBeDefined();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Include note Parking' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save 2 items' }));

    expect(await screen.findByText('Saved.')).toBeDefined();
    expect(screen.getByText('2 tasks added.')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Save 2 items' })).toBeNull();
    expect(commitRequests).toEqual([
      {
        captureId,
        tasks: [
          {
            title: 'Call the dentist',
            description: 'Book a check-up',
            priority: 'high',
            dueAt: '2026-12-25T20:00:00.000Z',
          },
          { title: 'Email Sam' },
        ],
      },
    ]);
    await waitFor(() => expect(stateRequests).toContain(captureId));
  });

  it('shows a saved receipt when the capture was already committed', async () => {
    server.use(
      http.get('https://api.test/api/capture/:captureId', () => HttpResponse.json(savedState)),
    );
    renderBlock();

    expect(await screen.findByText('Saved.')).toBeDefined();
    expect(screen.getByText('2 tasks · 1 note added.')).toBeDefined();
    expect(screen.queryByRole('button', { name: /Save/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'View tasks' }).getAttribute('href')).toBe('/tasks');
  });

  it('opens the full editor in review mode for edits', async () => {
    renderBlock();

    fireEvent.click(screen.getByRole('button', { name: 'Review & edit' }));

    expect(await screen.findByRole('dialog', { name: 'Brain dump' })).toBeDefined();
    expect(screen.getByText('3 items found')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Save 3 items' })).toBeDefined();
    expect(screen.queryByLabelText("What's on your mind?")).toBeNull();
  });

  it('does not send a commit when validation fails', async () => {
    server.use(
      http.post('https://api.test/api/capture/commit', () =>
        HttpResponse.json({ message: 'Boom' }, { status: 500 }),
      ),
    );
    renderBlock();

    fireEvent.click(screen.getByRole('button', { name: 'Save 3 items' }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Boom');
    });
    expect(screen.queryByText('Saved.')).toBeNull();
  });
});
