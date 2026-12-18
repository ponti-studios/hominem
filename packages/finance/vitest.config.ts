import { defineConfig } from 'vitest/config';

import { TEST_DATABASE_SETUP, TEST_DATABASE_URL } from '@hominem/db/test/database-url';

export default defineConfig({
  test: {
    globalSetup: [TEST_DATABASE_SETUP],
    globals: true,
    environment: 'node',
    env: {
      DATABASE_URL: TEST_DATABASE_URL,
      NODE_ENV: 'test',
    },
    include: ['src/**/*.test.ts'],
    fileParallelism: false,
  },
});
