import { HonoProvider } from '@hominem/rpc/react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter } from 'react-router';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { BrainDumpDialog } from './brain-dump-dialog';

const extractRequests: unknown[] = [];
const commitRequests: unknown[] = [];
const captureId = '00000000-0000-4000-8000-000000000010';

const server = setupServer(
  http.post('https://api.test/api/capture/extract', async ({ request }) => {
    const body = await request.json();
    extractRequests.push(body);
    return HttpResponse.json({
      captureId,
      proposal: {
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
      },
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
  extractRequests.length = 0;
  commitRequests.length = 0;
});
afterAll(() => server.close());

function renderDialog() {
  const onOpenChange = vi.fn();
  render(
    <MemoryRouter>
      <HonoProvider config={{ baseUrl: 'https://api.test' }}>
        <BrainDumpDialog open onOpenChange={onOpenChange} />
      </HonoProvider>
    </MemoryRouter>,
  );
  return { onOpenChange };
}

describe('BrainDumpDialog', () => {
  it('extracts editable tasks and notes, then saves only the selected items', async () => {
    renderDialog();

    fireEvent.change(screen.getByLabelText("What's on your mind?"), {
      target: {
        value:
          'Call the dentist tomorrow, email Sam about the deck by Friday, and remember level 3.',
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Organize' }));

    expect(await screen.findByText("One thing I wasn't sure about:")).toBeDefined();
    expect(screen.getByText('Which Sam do you mean?')).toBeDefined();
    expect(extractRequests).toHaveLength(1);
    expect(extractRequests[0]).toMatchObject({
      text: 'Call the dentist tomorrow, email Sam about the deck by Friday, and remember level 3.',
      referenceDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      timezone: expect.any(String),
    });

    const tasks = screen.getByRole('region', { name: 'Tasks' });
    const notes = screen.getByRole('region', { name: 'Notes' });
    expect(within(tasks).getByText('Tasks · 2')).toBeDefined();
    expect(within(notes).getByText('Notes · 1')).toBeDefined();

    const titleInputs = within(tasks).getAllByLabelText('Task title');
    fireEvent.change(titleInputs[0]!, { target: { value: 'Call the dentist' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Include note Parking' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save 2 items' }));

    expect(await screen.findByText('Saved.')).toBeDefined();
    expect(screen.getByText('2 tasks added.')).toBeDefined();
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
  });

  it('shows the server message when extraction is unavailable', async () => {
    server.use(
      http.post('https://api.test/api/capture/extract', () =>
        HttpResponse.json(
          { message: 'Your monthly AI token allowance has been reached.' },
          { status: 403 },
        ),
      ),
    );
    renderDialog();

    fireEvent.change(screen.getByLabelText("What's on your mind?"), {
      target: { value: 'Call the dentist' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Organize' }));

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Your monthly AI token allowance has been reached.',
    );
    expect(screen.getByRole('button', { name: 'Organize' })).toBeDefined();
  });

  it('requires content on selected notes before saving', async () => {
    server.use(
      http.post('https://api.test/api/capture/extract', () =>
        HttpResponse.json({
          captureId,
          proposal: { tasks: [], notes: [{ title: 'Parking', content: 'Level 3' }] },
        }),
      ),
    );
    renderDialog();

    fireEvent.change(screen.getByLabelText("What's on your mind?"), {
      target: { value: 'Remember level 3' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Organize' }));
    const content = await screen.findByLabelText('Note content');
    fireEvent.change(content, { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save 1 item' }));

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Give every selected task a title and every selected note some content.',
    );
    expect(commitRequests).toEqual([]);
  });
});
