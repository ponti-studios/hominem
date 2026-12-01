import { strict as assert } from 'node:assert';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';

import {
  plaidExchangePublicToken,
  plaidLinkTokenCreate,
} from '../../src/agent/connectors/plaid/client.ts';
import { startMockServer, type Route } from './fixtures/mock-server.ts';
import { plaidEnv, plaidRoutes } from './fixtures/plaid.ts';
import { rows, runWrapper, tmpDb } from './helpers.ts';

const PLAID = 'connectors/plaid/plaid.ts';

let dir: string;
let dbFile: string;
let envFile: string;
let server: Awaited<ReturnType<typeof startMockServer>>;

/** The bank the fake Link hands over next, and every Link token request it saw. */
let nextBank: { item: string; institution: string; mask: string } | undefined;
let linkRequests: Array<Record<string, unknown>> = [];

const bankRoutes: Route = (url, request, input) => {
  if (url.pathname === '/link/token/create') linkRequests.push(input);
  const bank = nextBank;
  if (bank && url.pathname === '/item/public_token/exchange') {
    return [200, { access_token: `access-${bank.item}`, item_id: bank.item }];
  }
  if (bank && url.pathname === '/item/get') {
    return [200, { item: { institution_id: bank.institution, institution_name: 'Other Bank' } }];
  }
  if (bank && url.pathname === '/accounts/get') {
    return [200, { accounts: [{ account_id: `account-${bank.item}`, mask: bank.mask }] }];
  }
  return plaidRoutes(url, request, input);
};

function storedBanks(): string[][] {
  const items = JSON.parse(readFileSync(join(dir, 'plaid_items.json'), 'utf8')) as Array<{
    itemId: string;
    accessToken: string;
  }>;
  return items.map((item) => [item.itemId, item.accessToken]);
}

beforeEach(async () => {
  nextBank = undefined;
  linkRequests = [];
  dir = mkdtempSync(join(tmpdir(), 'hominem-plaid-'));
  dbFile = tmpDb(dir);
  envFile = join(dir, 'env');
  server = await startMockServer(bankRoutes);
});

afterEach(async () => {
  await server.close();
  rmSync(dir, { recursive: true, force: true });
  delete process.env.HOMINEM_AGENT_ENV_FILE;
  delete process.env.PLAID_CLIENT_ID;
  delete process.env.PLAID_SECRET;
  delete process.env.PLAID_ENV;
  delete process.env.PLAID_API_BASE;
  delete process.env.PLAID_ACCESS_TOKEN;
  delete process.env.PLAID_ITEM_ID;
});

test('plaid: status reports configuration without secrets', async () => {
  const result = await runWrapper(PLAID, plaidEnv(server.url, dbFile, envFile), ['status']);
  assert.equal(result.status, 0, result.stderr);
  const body = JSON.parse(result.stdout);
  assert.equal(body.environment, 'sandbox');
  assert.equal(body.clientIdConfigured, true);
  assert.equal(body.secretConfigured, true);
  assert.equal(body.accessTokenConfigured, true);
  assert.doesNotMatch(result.stdout, /test-secret|test-access|test-client/);
});

test('plaid: accounts is read and audited', async () => {
  const result = await runWrapper(PLAID, plaidEnv(server.url, dbFile, envFile), ['accounts']);
  assert.equal(result.status, 0);
  const body = JSON.parse(result.stdout);
  assert.equal(body.data.accounts[0].mask, '1234');
  const events = rows(dbFile, 'events');
  assert.equal(events.length, 1);
  assert.equal(events[0]?.service, 'accounts');
  assert.equal(events[0]?.http_status, 200);
});

test('plaid: transactions returns dated rows and never logs the access token', async () => {
  const result = await runWrapper(PLAID, plaidEnv(server.url, dbFile, envFile), [
    'transactions',
    '--since',
    '2026-11-20',
    '--until',
    '2026-11-25',
  ]);
  assert.equal(result.status, 0);
  const body = JSON.parse(result.stdout);
  assert.equal(body.data.transactions[0].merchant_name, 'Synthetic Coffee');
  const events = rows(dbFile, 'events');
  assert.equal(events.length, 2);
  assert.ok(!JSON.stringify(events).includes('test-access'));
});

test('plaid: link and exchange use mock endpoints and persist secrets only to env', async () => {
  process.env.HOMINEM_AGENT_ENV_FILE = envFile;
  process.env.PLAID_CLIENT_ID = 'test-client';
  process.env.PLAID_SECRET = 'test-secret';
  process.env.PLAID_ENV = 'sandbox';
  process.env.PLAID_API_BASE = server.url;

  const link = await plaidLinkTokenCreate();
  assert.equal(link.linkToken, 'link-synthetic');
  const exchange = await plaidExchangePublicToken('public-synthetic');
  assert.equal(exchange.itemId, 'item-synthetic');
  assert.equal(exchange.institution, 'Synth Bank');

  assert.deepEqual(storedBanks(), [['item-synthetic', 'access-synthetic']]);
});

test('plaid: a second bank keeps the first, and the same bank twice is refused', async () => {
  process.env.HOMINEM_AGENT_ENV_FILE = envFile;
  process.env.PLAID_CLIENT_ID = 'test-client';
  process.env.PLAID_SECRET = 'test-secret';
  process.env.PLAID_ENV = 'sandbox';
  process.env.PLAID_API_BASE = server.url;

  await plaidExchangePublicToken('public-first');
  nextBank = { item: 'item-second', institution: 'ins_other', mask: '9999' };
  await plaidExchangePublicToken('public-second');
  assert.deepEqual(storedBanks(), [
    ['item-synthetic', 'access-synthetic'],
    ['item-second', 'access-item-second'],
  ]);

  nextBank = { item: 'item-twin', institution: 'ins_synth', mask: '1234' };
  await assert.rejects(
    plaidExchangePublicToken('public-twin'),
    /already connected.*--repair item-synthetic/,
  );
  assert.equal(storedBanks().length, 2);
});

test('plaid: asks for US and UK banks, two years, and statements only where offered', async () => {
  process.env.HOMINEM_AGENT_ENV_FILE = envFile;
  process.env.PLAID_CLIENT_ID = 'test-client';
  process.env.PLAID_SECRET = 'test-secret';
  process.env.PLAID_ENV = 'sandbox';
  process.env.PLAID_API_BASE = server.url;

  await plaidLinkTokenCreate();
  assert.deepEqual(linkRequests.at(-1)?.country_codes, ['US', 'GB']);
  assert.deepEqual(linkRequests.at(-1)?.products, ['transactions']);
  assert.deepEqual(linkRequests.at(-1)?.optional_products, ['liabilities']);
  assert.deepEqual(linkRequests.at(-1)?.transactions, { days_requested: 730 });

  const bank = await plaidExchangePublicToken('public-synthetic');
  await plaidLinkTokenCreate({}, bank);
  assert.equal(linkRequests.at(-1)?.access_token, 'access-synthetic');
  assert.equal(linkRequests.at(-1)?.products, undefined);
});
