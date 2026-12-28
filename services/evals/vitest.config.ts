import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['**/*.test.{ts,tsx}', '!node_modules/**', '!runs/**', '!models/dist/**'] },
});
