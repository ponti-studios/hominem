import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test } from '@playwright/test';

const authPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../.auth/collaborator-user.json',
);

test('prepare the authenticated collaborator browser state', async ({ page, context }) => {
  const sessionCookie = process.env.E2E_COLLABORATOR_SESSION_COOKIE;
  if (!sessionCookie) {
    throw new Error(
      'E2E_COLLABORATOR_SESSION_COOKIE is required. Run `eval "$(E2E_TEST_EMAIL=e2e-collaborator@test.hakumi.io E2E_EXPORT_PREFIX=E2E_COLLABORATOR pnpm --filter @hominem/api --silent e2e:setup 2>/dev/null | grep \'export \')"` first.',
    );
  }

  const separator = sessionCookie.indexOf('=');
  if (separator <= 0) {
    throw new Error('E2E_COLLABORATOR_SESSION_COOKIE must be a name=value cookie');
  }

  const webUrl = process.env.WEB_URL ?? 'https://web.hominem.localhost';
  const webHost = new URL(webUrl).hostname;
  const isLocalhost = webHost === 'localhost' || webHost === '127.0.0.1';

  await context.addCookies([
    {
      name: sessionCookie.slice(0, separator),
      value: sessionCookie.slice(separator + 1),
      domain: isLocalhost
        ? webHost
        : webHost.endsWith('.hominem.localhost')
          ? '.hominem.localhost'
          : webHost,
      path: '/',
      httpOnly: true,
      secure: !isLocalhost,
      sameSite: 'Lax',
    },
  ]);
  await page.goto('/collections');
  await expect(page.getByRole('heading', { name: 'Collections' })).toBeVisible();
  await mkdir(path.dirname(authPath), { recursive: true });
  await context.storageState({ path: authPath });
});
