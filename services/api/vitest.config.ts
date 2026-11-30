import 'dotenv/config';
import { defineConfig } from 'vitest/config';

import { TEST_DATABASE_SETUP, TEST_DATABASE_URL } from '@hominem/db/test/database-url';

export default defineConfig({
  test: {
    globalSetup: [TEST_DATABASE_SETUP],
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['./src/testkit/setup.ts'],
    hookTimeout: 30_000,
    testTimeout: 30_000,
    env: {
      ENV: 'scripted',
      BETTER_AUTH_SECRET: 'ci-test-better-auth-secret-32-characters',
      DATABASE_URL: TEST_DATABASE_URL,
      NODE_ENV: 'test',
      OPENROUTER_API_KEY: 'some-random-key',
      REDIS_URL: 'redis://localhost:6379',
      RESEND_API_KEY: 'some-resend-api-key',
      RESEND_FROM_EMAIL: 'test@example.com',
      RESEND_FROM_NAME: 'Test Sender',
    },
  },
});
