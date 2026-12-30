import { defineConfig } from 'vitest/config';

import { TEST_DATABASE_URL } from '@hominem/db/test/database-url';

// Dedicated config for the REST/DB benchmark suite. It only talks to the local TEST Postgres
// (port 4433); it deliberately does not run the test suite's global migration setup.
export default defineConfig({
  test: {
    include: ['bench/rest/**/*.bench.ts'],
    fileParallelism: false,
    hookTimeout: 600_000,
    testTimeout: 600_000,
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
