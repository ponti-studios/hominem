import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const SERVER = 'postgresql://postgres:postgres@127.0.0.1:4433';
const checkout = fileURLToPath(new URL('../../../../', import.meta.url));

/**
 * Tests use fixed user IDs, so two checkouts sharing a database delete each other's rows. Each local
 * checkout gets its own. GitHub gives every job a fresh server, so it keeps the one it declares.
 */
export const TEST_DATABASE_NAME = process.env.GITHUB_ACTIONS
  ? 'hominem-test'
  : `hominem-test-${createHash('sha256').update(checkout).digest('hex').slice(0, 8)}`;

export const TEST_DATABASE_URL = `${SERVER}/${TEST_DATABASE_NAME}`;

/** Absolute path, for the `globalSetup` of every suite that reaches the database. */
export const TEST_DATABASE_SETUP = fileURLToPath(new URL('./global-setup.ts', import.meta.url));

export const TEST_SERVER_URL = `${SERVER}/postgres`;
