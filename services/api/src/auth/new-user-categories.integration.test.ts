import { randomUUID } from 'node:crypto';

import { authDb, db } from '@hominem/db/core';
import { PERSONAL_FINANCE_CATEGORY_SEED, seedFinanceCategories } from '@hominem/finance-services';
import { resendMock } from '@hominem/services/email';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { createServer } from '../server';
import { getScriptedEmail } from '../testkit/scripted-providers';
import { createTestEnv } from '../testkit/server';
import { createBetterAuthServer } from './better-auth';

vi.mock('@hominem/finance-services', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@hominem/finance-services')>();
  return { ...actual, seedFinanceCategories: vi.fn(actual.seedFinanceCategories) };
});

const apiUrl = 'http://localhost:4040';
const signInResponseSchema = z.object({ user: z.object({ id: z.string() }) });

describe('default categories for new users', () => {
  let app: ReturnType<typeof createServer>;
  const createdUserIds: string[] = [];

  beforeAll(() => {
    const testEnv = createTestEnv({ API_URL: apiUrl });
    app = createServer({ env: testEnv, auth: createBetterAuthServer(testEnv) });
    // Same wiring as the OAuth integration test: API calls go to the local app and the
    // email provider call is answered by the scripted responder.
    const realFetch = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : input.toString();
      if (url.startsWith(apiUrl)) return app.request(new Request(input, init));
      if (url === `${resendMock.route.origin}${resendMock.route.path}`) {
        const request =
          input instanceof Request ? new Request(input, init) : new Request(url, init);
        const response = await resendMock.route.responder(await request.text());
        return new Response(response.frames.map((frame) => frame.data).join(''), {
          status: response.status,
          headers: response.headers,
        });
      }
      return realFetch(input, init);
    });
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    for (const id of createdUserIds) {
      await authDb.deleteFrom('user').where('id', '=', id).execute();
    }
  });

  async function signIn(email: string) {
    const send = await app.request(`${apiUrl}/api/auth/email-otp/send-verification-otp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, type: 'sign-in' }),
    });
    expect(send.status).toBe(200);
    const response = await app.request(`${apiUrl}/api/auth/sign-in/email-otp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, otp: getScriptedEmail(email)?.otp, name: 'Category Test' }),
    });
    expect(response.status).toBe(200);
    const { user } = signInResponseSchema.parse(await response.json());
    if (!createdUserIds.includes(user.id)) createdUserIds.push(user.id);
    return user.id;
  }

  async function categoryNames(userId: string) {
    const rows = await db
      .selectFrom('app.financeCategories')
      .select('name')
      .where('userId', '=', userId)
      .execute();
    return rows.map(({ name }) => name).toSorted();
  }

  it('gives a new user the default set, and signing in again adds nothing', async () => {
    const email = `new-user-categories-${randomUUID()}@hominem.test`;

    const userId = await signIn(email);
    expect(await categoryNames(userId)).toEqual(
      [...PERSONAL_FINANCE_CATEGORY_SEED.categories].toSorted(),
    );

    expect(await signIn(email)).toBe(userId);
    expect(await categoryNames(userId)).toHaveLength(
      PERSONAL_FINANCE_CATEGORY_SEED.categories.length,
    );
  });

  it('keeps users separate', async () => {
    const first = await signIn(`new-user-categories-${randomUUID()}@hominem.test`);
    const second = await signIn(`new-user-categories-${randomUUID()}@hominem.test`);

    expect(await categoryNames(first)).toHaveLength(
      PERSONAL_FINANCE_CATEGORY_SEED.categories.length,
    );
    expect(await categoryNames(second)).toHaveLength(
      PERSONAL_FINANCE_CATEGORY_SEED.categories.length,
    );
  });

  it('still signs the user in when the categories cannot be added', async () => {
    vi.mocked(seedFinanceCategories).mockRejectedValueOnce(new Error('database unavailable'));

    const userId = await signIn(`new-user-categories-${randomUUID()}@hominem.test`);

    expect(await categoryNames(userId)).toEqual([]);
  });
});
