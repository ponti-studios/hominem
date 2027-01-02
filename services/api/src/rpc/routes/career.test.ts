import { randomUUID } from 'node:crypto';

import { pool } from '@hominem/db/core';
import { db } from '@hominem/db/core';
import { Hono } from 'hono';
import { beforeAll, describe, expect, it } from 'vitest';

import { patchJson, postJson } from '../../testkit/rpc-test-app';
import type { AppContext, RpcUser } from '../middleware/auth';
import { apiErrorHandler } from '../middleware/error';
import { careerRoutes } from './career';

const userId = 'a1000001-0000-4000-8000-000000000001';
const otherUserId = 'a1000001-0000-4000-8000-000000000002';
const applicationId = 'a1000002-0000-4000-8000-000000000001';

function makeUser(id: string): RpcUser {
  return {
    id,
    email: `${id}@test.dev`,
    name: 'Career Test User',
    emailVerified: true,
    image: null,
    isAdmin: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function createApp(asUserId: string) {
  const user = makeUser(asUserId);
  return new Hono<AppContext>()
    .onError(apiErrorHandler)
    .use('*', async (c, next) => {
      c.set('auth', { user, userId: user.id, credential: 'session', scopes: [] });
      await next();
    })
    .route('/career', careerRoutes);
}

beforeAll(async () => {
  for (const id of [userId, otherUserId]) {
    await pool.query(
      `INSERT INTO "user" (id, name, email, "emailVerified") VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING`,
      [id, 'Career Test User', `${id}@test.dev`, true],
    );
  }

  await db
    .insertInto('app.careerApplications')
    .values({
      id: applicationId,
      ownerUserid: userId,
      company: 'Acme',
      title: 'Engineer',
      status: 'REJECTED',
    })
    .onConflict((oc) => oc.column('id').doNothing())
    .execute();
});

describe('career skills routes', () => {
  it('round-trips create -> list -> update -> delete', async () => {
    const app = createApp(userId);

    const created = await postJson(app, '/career/skills/create', {
      name: 'TypeScript',
      category: 'technical',
      level: 70,
    });
    expect(created.status).toBe(201);
    const createdBody = await created.json();
    expect(createdBody.name).toBe('TypeScript');

    const listed = await app.request('/career/skills');
    expect(listed.status).toBe(200);
    const listedBody = await listed.json();
    expect(listedBody.skills.some((s: { id: string }) => s.id === createdBody.id)).toBe(true);

    const updated = await postJson(app, '/career/skills/update', {
      id: createdBody.id,
      data: { level: 90 },
    });
    expect(updated.status).toBe(200);
    const updatedBody = await updated.json();
    expect(updatedBody.level).toBe(90);

    const deleted = await postJson(app, '/career/skills/delete', { id: createdBody.id });
    expect(deleted.status).toBe(200);

    const listedAfter = await app.request('/career/skills');
    const listedAfterBody = await listedAfter.json();
    expect(listedAfterBody.skills.some((s: { id: string }) => s.id === createdBody.id)).toBe(false);
  });

  it('rejects updating another owner skill with 404', async () => {
    const owner = createApp(userId);
    const intruder = createApp(otherUserId);

    const created = await postJson(owner, '/career/skills/create', { name: 'Rust' });
    const { id } = await created.json();

    const attempt = await postJson(intruder, '/career/skills/update', {
      id,
      data: { level: 1 },
    });
    expect(attempt.status).toBe(404);

    await postJson(owner, '/career/skills/delete', { id });
  });
});

describe('career wishlist routes', () => {
  it('round-trips create, list, update, and delete', async () => {
    const app = createApp(userId);
    const created = await postJson(app, '/career/wishlist', { company: 'OpenAI' });
    expect(created.status).toBe(201);
    const createdBody = await created.json();
    expect(createdBody.company.company).toBe('OpenAI');

    const listed = await app.request('/career/wishlist');
    const listedBody = await listed.json();
    expect(
      listedBody.companies.some((company: { id: string }) => company.id === createdBody.company.id),
    ).toBe(true);

    const updated = await patchJson(app, `/career/wishlist/${createdBody.company.id}`, {
      company: 'OpenAI Research',
    });
    expect(updated.status).toBe(200);
    await expect(updated.json()).resolves.toMatchObject({
      company: { company: 'OpenAI Research' },
    });

    const deleted = await app.request(`/career/wishlist/${createdBody.company.id}`, {
      method: 'DELETE',
    });
    expect(deleted.status).toBe(200);
    await expect(deleted.json()).resolves.toEqual({ removed: true });
  });

  it('does not mutate a non-wishlist application', async () => {
    const app = createApp(userId);
    const response = await patchJson(app, `/career/wishlist/${applicationId}`, {
      company: 'Not Acme',
    });

    expect(response.status).toBe(404);
  });
});

describe('career engagement routes', () => {
  it('rejects the removed target filter', async () => {
    const response = await createApp(userId).request('/career/engagements?type=target');

    expect(response.status).toBe(400);
  });

  it('round-trips engagement update and delete', async () => {
    const app = createApp(userId);
    const engagement = await db
      .insertInto('app.careerEngagements')
      .values({ ownerUserid: userId, company: 'Acme', title: 'Engineer' })
      .returning('id')
      .executeTakeFirstOrThrow();

    const updated = await postJson(app, '/career/engagements/update', {
      id: engagement.id,
      data: { title: 'Senior Engineer', salaryLow: 9000000, currency: 'EUR' },
    });
    expect(updated.status).toBe(200);
    await expect(updated.json()).resolves.toMatchObject({
      title: 'Senior Engineer',
      salaryLow: 9000000,
      currency: 'EUR',
    });

    const deleted = await postJson(app, '/career/engagements/delete', { id: engagement.id });
    expect(deleted.status).toBe(200);
    await expect(deleted.json()).resolves.toEqual({ removed: true });
  });

  it('returns 404 when updating or deleting another owner engagement', async () => {
    const intruder = createApp(otherUserId);
    const engagement = await db
      .insertInto('app.careerEngagements')
      .values({ ownerUserid: userId, company: 'Private Co', title: 'Private role' })
      .returning('id')
      .executeTakeFirstOrThrow();

    const update = await postJson(intruder, '/career/engagements/update', {
      id: engagement.id,
      data: { title: 'Leaked' },
    });
    expect(update.status).toBe(404);

    const remove = await postJson(intruder, '/career/engagements/delete', { id: engagement.id });
    expect(remove.status).toBe(404);

    await db.deleteFrom('app.careerEngagements').where('id', '=', engagement.id).execute();
  });

  it('creates an engagement via the create route', async () => {
    const app = createApp(userId);

    const created = await postJson(app, '/career/engagements/create', {
      company: 'New Co',
      title: 'Staff Engineer',
    });
    expect(created.status).toBe(201);
    const body = await created.json();
    expect(body).toMatchObject({ company: 'New Co', title: 'Staff Engineer' });

    await postJson(app, '/career/engagements/delete', { id: body.id });
  });
});

describe('career application create/update/delete routes', () => {
  it('round-trips create -> update -> delete', async () => {
    const app = createApp(userId);

    const created = await postJson(app, '/career/applications/create', {
      company: 'Round Trip Co',
      title: 'Backend Engineer',
    });
    expect(created.status).toBe(201);
    const createdBody = await created.json();
    expect(createdBody).toMatchObject({ company: 'Round Trip Co', title: 'Backend Engineer' });

    const listed = await app.request('/career/applications');
    const listedBody = await listed.json();
    expect(listedBody.applications.some((a: { id: string }) => a.id === createdBody.id)).toBe(true);

    const updated = await postJson(app, '/career/applications/update', {
      id: createdBody.id,
      data: { status: 'REJECTED' },
    });
    expect(updated.status).toBe(200);
    await expect(updated.json()).resolves.toMatchObject({ status: 'REJECTED' });

    const deleted = await postJson(app, '/career/applications/delete', { id: createdBody.id });
    expect(deleted.status).toBe(200);
    await expect(deleted.json()).resolves.toEqual({ removed: true });
  });

  it('keeps the stage count, offer flag and current stage in write responses', async () => {
    const app = createApp(userId);
    const posting = {
      company: 'Counted Co',
      title: 'Backend Engineer',
      jobPostingUrl: `https://jobs.example.com/${randomUUID()}`,
    };
    const staged = { stageCount: 1, hasOffer: false, currentStage: expect.any(String) };

    const created = await postJson(app, '/career/applications/create', {
      ...posting,
      status: 'SCREENING',
    });
    const createdBody = await created.json();
    expect(createdBody).toMatchObject(staged);

    const stage = await db
      .selectFrom('app.careerApplicationStages')
      .select('id')
      .where('applicationId', '=', createdBody.id)
      .executeTakeFirstOrThrow();
    await db
      .insertInto('app.careerApplicationsOffers')
      .values({ applicationId: createdBody.id, stageId: stage.id })
      .execute();
    const offered = { ...staged, hasOffer: true };

    const updated = await postJson(app, '/career/applications/update', {
      id: createdBody.id,
      data: { notes: 'went well' },
    });
    await expect(updated.json()).resolves.toMatchObject(offered);

    await postJson(app, '/career/applications/update', {
      id: createdBody.id,
      data: { postingText: 'Build the thing.', salaryMin: 90000, salaryCurrency: 'GBP' },
    });
    const detail = await app.request(`/career/applications/${createdBody.id}`);
    await expect(detail.json()).resolves.toMatchObject({
      application: { postingText: 'Build the thing.', salaryMin: 90000, salaryCurrency: 'GBP' },
    });

    const again = await postJson(app, '/career/applications/create', posting);
    await expect(again.json()).resolves.toMatchObject(offered);
  });

  it('returns 404 when updating or deleting another owner application', async () => {
    const owner = createApp(userId);
    const intruder = createApp(otherUserId);
    const created = await postJson(owner, '/career/applications/create', {
      company: 'Private App Co',
      title: 'Private role',
    });
    const { id } = await created.json();

    const update = await postJson(intruder, '/career/applications/update', {
      id,
      data: { status: 'SCREENING' },
    });
    expect(update.status).toBe(404);

    const remove = await postJson(intruder, '/career/applications/delete', { id });
    expect(remove.status).toBe(404);

    await postJson(owner, '/career/applications/delete', { id });
  });
});

describe('career education create/update/delete routes', () => {
  it('round-trips create -> list -> update -> delete', async () => {
    const app = createApp(userId);

    const created = await postJson(app, '/career/education/create', {
      school: 'State University',
      degree: 'B.S. Computer Science',
    });
    expect(created.status).toBe(201);
    const createdBody = await created.json();
    expect(createdBody.school).toBe('State University');

    const listed = await app.request('/career/education');
    const listedBody = await listed.json();
    expect(listedBody.education.some((e: { id: string }) => e.id === createdBody.id)).toBe(true);

    const updated = await postJson(app, '/career/education/update', {
      id: createdBody.id,
      data: { degree: 'M.S. Computer Science' },
    });
    expect(updated.status).toBe(200);
    await expect(updated.json()).resolves.toMatchObject({ degree: 'M.S. Computer Science' });

    const deleted = await postJson(app, '/career/education/delete', { id: createdBody.id });
    expect(deleted.status).toBe(200);
    await expect(deleted.json()).resolves.toEqual({ removed: true });
  });

  it('returns 404 when updating or deleting another owner education entry', async () => {
    const owner = createApp(userId);
    const intruder = createApp(otherUserId);
    const created = await postJson(owner, '/career/education/create', {
      school: 'Private University',
    });
    const { id } = await created.json();

    const update = await postJson(intruder, '/career/education/update', {
      id,
      data: { degree: 'Leaked degree' },
    });
    expect(update.status).toBe(404);

    const remove = await postJson(intruder, '/career/education/delete', { id });
    expect(remove.status).toBe(404);

    await postJson(owner, '/career/education/delete', { id });
  });
});

describe('career projects, testimonials, certifications, social-links', () => {
  it('creates and lists a project', async () => {
    const app = createApp(userId);
    const standalone = await postJson(app, '/career/projects/create', {
      title: `Standalone project ${randomUUID()}`,
    });
    expect(standalone.status).toBe(201);
    const standaloneBody = await standalone.json();
    expect(standaloneBody.engagements).toEqual([]);
    await postJson(app, '/career/projects/delete', { id: standaloneBody.id });

    const engagement = await db
      .insertInto('app.careerEngagements')
      .values({ ownerUserid: userId, company: 'Acme', title: 'Engineer' })
      .returning('id')
      .executeTakeFirstOrThrow();
    const created = await postJson(app, '/career/projects/create', {
      title: 'Side Project',
      technologies: ['TypeScript', 'React'],
      status: 'IN_PROGRESS',
      engagementIds: [engagement.id],
    });
    expect(created.status).toBe(201);
    const createdBody = await created.json();
    expect(createdBody).toMatchObject({ title: 'Side Project', status: 'IN_PROGRESS' });
    expect(createdBody.engagements).toEqual([
      { id: engagement.id, company: 'Acme', title: 'Engineer', kind: 'EMPLOYMENT' },
    ]);

    const listed = await app.request('/career/projects');
    const body = await listed.json();
    expect(body.projects).toContainEqual(
      expect.objectContaining({
        title: 'Side Project',
        engagements: [
          { id: engagement.id, company: 'Acme', title: 'Engineer', kind: 'EMPLOYMENT' },
        ],
      }),
    );

    const project = body.projects.find((item: { title: string }) => item.title === 'Side Project');
    expect(project).toBeDefined();

    const updated = await postJson(app, '/career/projects/update', {
      id: project.id,
      data: { engagementIds: [] },
    });
    expect(updated.status).toBe(200);
    await expect(updated.json()).resolves.toMatchObject({ engagements: [] });

    await postJson(app, '/career/projects/delete', { id: project.id });
    await db.deleteFrom('app.careerEngagements').where('id', '=', engagement.id).execute();
  });

  it('does not expose another owner project or engagement', async () => {
    const owner = createApp(userId);
    const intruder = createApp(otherUserId);
    const engagement = await db
      .insertInto('app.careerEngagements')
      .values({ ownerUserid: userId, company: 'Private Co', title: 'Private role' })
      .returning('id')
      .executeTakeFirstOrThrow();
    const created = await postJson(owner, '/career/projects/create', {
      title: `Private project ${randomUUID()}`,
      engagementIds: [engagement.id],
    });
    const project = await created.json();

    const listed = await intruder.request('/career/projects');
    const body = await listed.json();
    expect(body.projects.some((item: { id: string }) => item.id === project.id)).toBe(false);
    const update = await postJson(intruder, '/career/projects/update', {
      id: project.id,
      data: { title: 'Leaked project' },
    });
    expect(update.status).toBe(404);

    await postJson(owner, '/career/projects/delete', { id: project.id });
    await db.deleteFrom('app.careerEngagements').where('id', '=', engagement.id).execute();
  });

  it('creates and lists a testimonial', async () => {
    const app = createApp(userId);
    const created = await postJson(app, '/career/testimonials/create', {
      name: 'Jane Manager',
      content: 'Great to work with.',
    });
    expect(created.status).toBe(201);

    const listed = await app.request('/career/testimonials');
    const body = await listed.json();
    expect(body.testimonials.some((t: { name: string }) => t.name === 'Jane Manager')).toBe(true);
  });

  it('creates and lists a certification', async () => {
    const app = createApp(userId);
    const created = await postJson(app, '/career/certifications/create', {
      name: 'AWS Certified',
      issuingOrganization: 'AWS',
    });
    expect(created.status).toBe(201);

    const listed = await app.request('/career/certifications');
    const body = await listed.json();
    expect(body.certifications.some((c: { name: string }) => c.name === 'AWS Certified')).toBe(
      true,
    );
  });

  it('saves and reads social links', async () => {
    const app = createApp(userId);
    const saved = await postJson(app, '/career/social-links/save', {
      github: 'https://github.com/example',
    });
    expect(saved.status).toBe(200);

    const read = await app.request('/career/social-links');
    const body = await read.json();
    expect(body.socialLinks?.github).toBe('https://github.com/example');
  });
});

describe('career application notes and files', () => {
  it('round-trips a note on an owned application', async () => {
    const app = createApp(userId);

    const created = await postJson(app, `/career/applications/${applicationId}/notes/create`, {
      content: 'Phone screen went well.',
    });
    expect(created.status).toBe(201);
    const { id } = await created.json();

    const listed = await app.request(`/career/applications/${applicationId}/notes`);
    const body = await listed.json();
    expect(body.notes.some((n: { id: string }) => n.id === id)).toBe(true);

    const updated = await postJson(app, `/career/applications/${applicationId}/notes/update`, {
      id,
      content: 'Panel booked.',
    });
    expect(updated.status).toBe(200);
    await expect(updated.json()).resolves.toMatchObject({ id, content: 'Panel booked.' });

    const intrusion = await postJson(
      createApp(otherUserId),
      `/career/applications/${applicationId}/notes/update`,
      { id, content: 'Should not be allowed.' },
    );
    expect(intrusion.status).toBe(404);

    const deleted = await postJson(app, `/career/applications/${applicationId}/notes/delete`, {
      id,
    });
    expect(deleted.status).toBe(200);
  });

  it('rejects notes on an application owned by another user with 404', async () => {
    const intruder = createApp(otherUserId);

    const attempt = await postJson(intruder, `/career/applications/${applicationId}/notes/create`, {
      content: 'Should not be allowed.',
    });
    expect(attempt.status).toBe(404);
  });

  it('signs links to the owner’s stored documents and no one else’s', async () => {
    const app = createApp(userId);
    const stored = [userId, otherUserId].map((id) => `/files/users/${id}/documents/cv.pdf`);
    const ids: string[] = [];
    for (const fileUrl of stored) {
      const created = await postJson(app, `/career/applications/${applicationId}/files/create`, {
        fileName: 'cv.pdf',
        fileUrl,
        fileType: 'application/pdf',
      });
      ids.push((await created.json()).id);
    }

    const listed = await app.request(`/career/applications/${applicationId}/files`);
    const { files } = await listed.json();
    const urls = ids.map((id) => files.find((file: { id: string }) => file.id === id).fileUrl);
    expect(urls[0]).toMatch(/^https:.*documents\/cv\.pdf\?ttl=300/);
    expect(urls[1]).toBe(stored[1]);

    for (const id of ids) {
      await postJson(app, `/career/applications/${applicationId}/files/delete`, { id });
    }
  });

  it('round-trips a file on an owned application', async () => {
    const app = createApp(userId);

    const created = await postJson(app, `/career/applications/${applicationId}/files/create`, {
      fileName: 'resume.pdf',
      fileUrl: 'https://storage.example.com/resume.pdf',
    });
    expect(created.status).toBe(201);
    const { id } = await created.json();

    const listed = await app.request(`/career/applications/${applicationId}/files`);
    const body = await listed.json();
    expect(body.files.some((f: { id: string }) => f.id === id)).toBe(true);

    const deleted = await postJson(app, `/career/applications/${applicationId}/files/delete`, {
      id,
    });
    expect(deleted.status).toBe(200);
  });
});
