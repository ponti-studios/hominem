import { http, HttpResponse } from 'msw';

import {
  applicationDetail,
  applicationNote,
  linkedFile,
  resumeDocument,
  screeningApplication,
  storedFile,
  wishlistApplication,
} from '../fixtures/career-applications';
import { API, get } from './places-api';

const post = (path: string, body: object, status = 200) =>
  http.post(`${API}/api/career${path}`, () => HttpResponse.json(body, { status }));

export const applicationHandlers = [
  get('/api/career/applications', {
    applications: [screeningApplication, wishlistApplication],
    next: null,
  }),
  get('/api/career/applications/app-1', { application: applicationDetail }),
  get('/api/career/applications/app-1/notes', { notes: [applicationNote] }),
  get('/api/career/applications/app-1/files', { files: [storedFile, linkedFile] }),
  get('/api/career/documents', { documents: [resumeDocument] }),
  get('/api/career/profile', { profile: { id: 'profile-1' } }),
  post('/applications/create', { ...screeningApplication, id: 'app-3' }, 201),
  post('/applications/update', screeningApplication),
  post('/applications/delete', { removed: true }),
  post('/applications/app-1/notes/create', applicationNote, 201),
  post('/applications/app-1/notes/update', applicationNote),
  post('/applications/app-1/notes/delete', { success: true }),
  post('/applications/app-1/files/create', storedFile, 201),
  post('/applications/app-1/files/delete', { success: true }),
  post('/documents', { document: { url: 'https://storage.test/stored.pdf' } }),
  post('/resume/analyze', { jobId: 'job-1' }),
  post('/resume/import', { profileId: 'profile-1', success: true }),
  post('/resume/customize', {
    customizedResume: '# Sam Lee',
    jobAnalysis: { recommendedKeywords: ['Scale'], requiredSkills: ['TypeScript'] },
  }),
  http.delete(`${API}/api/career/documents/:id`, () => HttpResponse.json({ deleted: true })),
];

/** The analysis stream with these events already in it. `open` leaves it waiting for more. */
export const analysisStream = (events: object[], { open = false } = {}) =>
  http.get(`${API}/api/career/resume/jobs/job-1/stream`, () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const event of events) {
          controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`));
        }
        if (!open) {
          controller.close();
        }
      },
    });
    return new HttpResponse(body, { headers: { 'Content-Type': 'text/event-stream' } });
  });

/** What reading the picked file from the phone returns. */
export const pickedFile = http.get(
  `${API}/picked.pdf`,
  () => new HttpResponse('%PDF', { headers: { 'Content-Type': 'application/pdf' } }),
);
