import { http, HttpResponse } from 'msw';

import { API, get } from './api-server';

export const CAPTURE_ID = '00000000-0000-4000-8000-000000000010';

export const proposal = {
  tasks: [
    {
      title: 'Call the dentist',
      description: 'Book a check-up',
      priority: 'high',
      dueAt: '2027-01-04T15:30:00.000Z',
    },
    { title: 'Email Sam' },
  ],
  notes: [{ title: 'Parking', content: 'Level 3, bay 14' }],
  question: 'Which Sam?',
};

const saved = {
  tasks: [{ id: 'task-1', title: 'Call the dentist', dueAt: null }],
  notes: [{ id: 'note-1', title: 'Parking', content: 'Level 3, bay 14' }],
};

export const savedCapture = { captureId: CAPTURE_ID, proposal, result: saved, status: 'saved' };

export const captureHandlers = [
  get(`/api/capture/${CAPTURE_ID}`, {
    captureId: CAPTURE_ID,
    proposal,
    result: null,
    status: 'draft',
  }),
  http.post(`${API}/api/capture/extract`, () =>
    HttpResponse.json({ captureId: CAPTURE_ID, proposal }),
  ),
  http.post(`${API}/api/capture/commit`, () => HttpResponse.json(saved, { status: 201 })),
];
