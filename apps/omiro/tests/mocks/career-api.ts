import { http, HttpResponse } from 'msw';

import {
  certification,
  currentRole,
  education,
  pastRole,
  profile,
  project,
  skill,
  testimonial,
} from '../fixtures/career';
import { API, get } from './places-api';

/** Accepts a write and answers with the record as it would be after it. */
const write = (path: string, record: object) =>
  http.post(`${API}${path}`, async ({ request }) => {
    const body: unknown = await request.json();
    const data = body && typeof body === 'object' && 'data' in body ? body.data : body;
    return HttpResponse.json({ ...record, ...(data && typeof data === 'object' ? data : {}) });
  });

const remove = (path: string) =>
  http.post(`${API}${path}`, () => HttpResponse.json({ removed: true }));

export const careerHandlers = [
  get('/api/career/profile/detail', { profile }),
  http.patch(`${API}/api/career/profile`, async ({ request }) => {
    const changes: unknown = await request.json();
    return HttpResponse.json({
      profile: { ...profile, ...(changes && typeof changes === 'object' ? changes : {}) },
    });
  }),
  http.post(`${API}/api/career/profile/image`, () =>
    HttpResponse.json({ imageUrl: 'https://images.test/ada.jpg' }),
  ),
  get('/api/career/social-links', { socialLinks: null }),
  write('/api/career/social-links/save', {
    github: null,
    linkedin: null,
    twitter: null,
    website: null,
  }),
  get('/api/career/engagements', { engagements: [currentRole, pastRole], nextCursor: null }),
  get('/api/career/engagements/work-1', currentRole),
  write('/api/career/engagements/create', { ...pastRole, id: 'work-3' }),
  write('/api/career/engagements/update', currentRole),
  remove('/api/career/engagements/delete'),
  get('/api/career/projects', { nextCursor: null, projects: [project] }),
  get('/api/career/projects/project-1', project),
  write('/api/career/projects/create', { ...project, id: 'project-2' }),
  write('/api/career/projects/update', project),
  remove('/api/career/projects/delete'),
  get('/api/career/skills', { nextCursor: null, skills: [skill] }),
  write('/api/career/skills/create', skill),
  write('/api/career/skills/update', skill),
  remove('/api/career/skills/delete'),
  get('/api/career/testimonials', { testimonials: [testimonial] }),
  write('/api/career/testimonials/create', testimonial),
  write('/api/career/testimonials/update', testimonial),
  remove('/api/career/testimonials/delete'),
  get('/api/career/education', { education: [education], nextCursor: null }),
  write('/api/career/education/create', education),
  write('/api/career/education/update', education),
  remove('/api/career/education/delete'),
  get('/api/career/certifications', { certifications: [certification], nextCursor: null }),
  write('/api/career/certifications/create', certification),
  write('/api/career/certifications/update', certification),
  remove('/api/career/certifications/delete'),
];
