/**
 * Native Plaid connector.
 *
 * `hominem plaid auth` creates a Link token, opens Plaid Link in the browser,
 * exchanges the resulting public token, and saves the connection in
 * ~/.hominem/plaid_items.json, one per bank. Read commands cover every bank.
 */
import { execFile } from 'node:child_process';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

import { bankName, type PlaidItem } from '../../../plaid-items.ts';
import { asRecord } from '../../guards.ts';
import {
  plaidAccounts,
  plaidConnectedItems,
  plaidItemState,
  plaidExchangePublicToken,
  plaidLinkTokenCreate,
  plaidLiabilities,
  plaidSetupStatus,
  plaidTransactionsWindow,
  type PlaidBody,
  type PlaidConfig,
} from './client.ts';

const AUTH_TIMEOUT_MS = 10 * 60_000;

async function openBrowser(url: string): Promise<void> {
  await new Promise<void>((resolve) => {
    execFile('open', [url], () => resolve());
  });
}

function usage(): void {
  process.stderr.write(
    'Usage:\n' +
      '  hominem plaid auth\n' +
      '  hominem plaid auth --repair ID\n' +
      '  hominem plaid status\n' +
      '  hominem plaid accounts [--credential-id ID]\n' +
      '  hominem plaid transactions --since YYYY-MM-DD --until YYYY-MM-DD [--credential-id ID]\n' +
      '  hominem plaid liabilities [--credential-id ID]\n',
  );
}

function send(res: ServerResponse, status: number, body: string, type = 'text/plain'): void {
  res.writeHead(status, {
    'content-type': type,
    'cache-control': 'no-store',
  });
  res.end(body);
}

function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      try {
        resolve(asRecord(JSON.parse(raw || '{}')) ?? {});
      } catch (error) {
        reject(error);
      }
    });
  });
}

function linkPage(linkToken: string): string {
  const tokenJson = JSON.stringify(linkToken);
  return `<!doctype html>
<meta charset="utf-8">
<title>Hominem Plaid Link</title>
<style>
body{font-family:-apple-system,BlinkMacSystemFont,sans-serif;margin:40px;color:#171717}
#state{margin-top:16px}
</style>
<h1>Connect a bank</h1>
<p id="state">Opening Plaid Link...</p>
<script src="https://cdn.plaid.com/link/v2/stable/link-initialize.js"></script>
<script>
const Plaid = window.Plaid;
if (!Plaid) {
  document.getElementById("state").textContent = "Plaid Link could not load.";
} else {
  const handler = Plaid.create({
    token: ${tokenJson},
    onSuccess: async (publicToken) => {
      document.getElementById("state").textContent = "Exchanging token...";
      const response = await fetch("/exchange", {
        method: "POST",
        headers: {"content-type":"application/json"},
        body: JSON.stringify({publicToken})
      });
      document.getElementById("state").textContent =
        response.ok ? "Connected. You can close this tab." : "Connection failed.";
    },
    onExit: () => {
      document.getElementById("state").textContent =
        "Link closed. Return to the terminal.";
    }
  });
  handler.open();
}
</script>`;
}

/** Opens Plaid Link and resolves with the bank it connected, or the one it repaired. */
async function runLink(repair?: PlaidItem): Promise<PlaidItem> {
  const { linkToken } = await plaidLinkTokenCreate({}, repair);
  let resolveLink: (item: PlaidItem) => void = () => {};
  let rejectLink: (error: Error) => void = () => {};
  const resultPromise = new Promise<PlaidItem>((resolve, reject) => {
    resolveLink = resolve;
    rejectLink = reject;
  });
  const server = createServer(async (req, res) => {
    if (req.url === '/' && req.method === 'GET') {
      send(res, 200, linkPage(linkToken), 'text/html');
      return;
    }
    if (req.url === '/exchange' && req.method === 'POST') {
      try {
        const body = await readJson(req);
        const publicToken = body.publicToken;
        if (typeof publicToken !== 'string' || !publicToken) {
          send(res, 400, 'Missing public token');
          return;
        }
        // A repair keeps the same connection, so there's nothing new to exchange.
        const item = repair ?? (await plaidExchangePublicToken(publicToken));
        send(res, 200, 'ok');
        resolveLink(item);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Plaid exchange failed';
        send(res, 500, message);
        rejectLink(new Error(message));
      }
      return;
    }
    send(res, 404, 'Not found');
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    server.close();
    throw new Error('Could not bind the Plaid Link callback.');
  }

  const url = `http://127.0.0.1:${address.port}/`;
  process.stdout.write(`Opening Plaid Link:\n${url}\n`);
  await openBrowser(url).catch(() => undefined);

  const timeout = setTimeout(
    () => rejectLink(new Error('Timed out waiting for Plaid Link')),
    AUTH_TIMEOUT_MS,
  );

  try {
    return await resultPromise;
  } finally {
    clearTimeout(timeout);
    server.close();
  }
}

/** Runs one read against every connected bank, or the one asked for, and merges the answers. */
async function eachBank(
  credentialId: string | undefined,
  read: (cfg: PlaidConfig & { itemId: string }) => Promise<PlaidBody>,
): Promise<PlaidBody> {
  const items = (await plaidConnectedItems()).filter(
    (item) => !credentialId || item.itemId === credentialId,
  );
  if (!items.length) {
    throw new Error(
      credentialId
        ? `No connected bank has the ID ${credentialId}.`
        : 'No bank is connected. Run `hominem plaid auth`.',
    );
  }
  const bodies: PlaidBody[] = [];
  for (const item of items) {
    try {
      bodies.push(
        await read({
          accessToken: item.accessToken,
          itemId: item.itemId,
          institution: item.institution,
        }),
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`${bankName(item)}: ${message}`, { cause: error });
    }
  }
  const credit = bodies.flatMap((body) => body.liabilities?.credit ?? []);
  return {
    institutions: bodies.flatMap((body) => body.institutions ?? []),
    accounts: bodies.flatMap((body) => body.accounts ?? []),
    ...(bodies.some((body) => body.transactions)
      ? { transactions: bodies.flatMap((body) => body.transactions ?? []) }
      : {}),
    ...(bodies.some((body) => body.liabilities) ? { liabilities: { credit } } : {}),
  };
}

/** Each connected bank and whether its sign-in still works. */
async function bankStates() {
  const states = [];
  for (const item of await plaidConnectedItems()) {
    let state = 'ok';
    try {
      const { error } = await plaidItemState(item.accessToken);
      if (error) state = error.error_code;
    } catch {
      state = 'could not be checked';
    }
    states.push({
      itemId: item.itemId,
      bank: bankName(item),
      state,
      ...(state === 'ITEM_LOGIN_REQUIRED'
        ? { fix: `hominem plaid auth --repair ${item.itemId}` }
        : {}),
    });
  }
  return states;
}

function option(argv: string[], name: string): string | undefined {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] : undefined;
}

function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export async function main(argv = process.argv.slice(2)): Promise<number> {
  const action = argv[0];
  if (!action || !['auth', 'status', 'accounts', 'transactions', 'liabilities'].includes(action)) {
    usage();
    return 2;
  }

  if (action === 'status') {
    const status = plaidSetupStatus();
    const ready =
      status.environmentConfigured && status.clientIdConfigured && status.secretConfigured;
    const banks = ready ? await bankStates() : [];
    process.stdout.write(
      `${JSON.stringify(
        {
          environment: status.environment,
          environmentConfigured: status.environmentConfigured,
          clientIdConfigured: status.clientIdConfigured,
          secretConfigured: status.secretConfigured,
          accessTokenConfigured: banks.length > 0,
          banks,
        },
        null,
        2,
      )}\n`,
    );
    return ready ? 0 : 2;
  }

  if (action === 'auth') {
    const status = plaidSetupStatus();
    if (!status.environmentConfigured || !status.clientIdConfigured || !status.secretConfigured) {
      await openBrowser('https://dashboard.plaid.com/developers/keys').catch(() => undefined);
      process.stderr.write(
        (!status.environmentConfigured
          ? 'PLAID_ENV is invalid. Use sandbox or production; development is not an API host.\n'
          : 'Plaid credentials are not configured.\n') +
          '1. Open the Plaid Dashboard and create/select an app.\n' +
          '2. Copy the client_id and the Production secret.\n' +
          '3. Add them to ~/.hominem/env:\n' +
          '   PLAID_CLIENT_ID=...\n' +
          '   PLAID_SECRET=...\n' +
          '   PLAID_ENV=sandbox|production\n' +
          '4. Re-run: hominem plaid auth\n',
      );
      return 2;
    }
    try {
      let repair: PlaidItem | undefined;
      if (argv.includes('--repair')) {
        const id = option(argv, '--repair');
        repair = (await plaidConnectedItems()).find((item) => item.itemId === id);
        if (!repair) {
          throw new Error('--repair needs the ID of a connected bank; see `hominem plaid status`.');
        }
      }
      const item = await runLink(repair);
      process.stdout.write(
        `${JSON.stringify({ ok: true, itemId: item.itemId, bank: bankName(item), repaired: Boolean(repair) }, null, 2)}\n`,
      );
      if (!repair) process.stdout.write('Next: hominem finance link\n');
      return 0;
    } catch (error) {
      process.stderr.write(
        `plaid auth: ${error instanceof Error ? error.message : String(error)}\n`,
      );
      return 1;
    }
  }

  try {
    const credentialId = option(argv, '--credential-id');
    if (action === 'accounts') {
      const body = await eachBank(credentialId, plaidAccounts);
      process.stdout.write(`${JSON.stringify({ ok: true, data: body }, null, 2)}\n`);
      return 0;
    }
    if (action === 'liabilities') {
      const body = await eachBank(credentialId, (cfg) => plaidLiabilities(cfg.itemId, cfg));
      process.stdout.write(`${JSON.stringify({ ok: true, data: body }, null, 2)}\n`);
      return 0;
    }
    const since = option(argv, '--since');
    const until = option(argv, '--until');
    if (!since || !until || !isDate(since) || !isDate(until)) {
      throw new Error('transactions requires --since YYYY-MM-DD --until YYYY-MM-DD');
    }
    const body = await eachBank(credentialId, (cfg) => plaidTransactionsWindow(since, until, cfg));
    process.stdout.write(`${JSON.stringify({ ok: true, data: body }, null, 2)}\n`);
    return 0;
  } catch (error) {
    process.stderr.write(
      `plaid ${action}: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    return 1;
  }
}
