import { checkbox, confirm, select } from '@inquirer/prompts';
import { z } from 'zod';

import { applyEnvDefaults } from './env.js';
import { getHominemAccessToken } from './hominem-auth.js';
import { HominemMcp } from './hominem.js';
import { plaidAccounts, starlingAccounts } from './wealth-providers.js';
import { plaidConfig, starlingConfig, WealthError } from './wealth.js';

const accountsSchema = z.object({
  accounts: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      accountType: z.string(),
      currencyCode: z.string(),
      balance: z.number(),
      provider: z.string().nullable(),
      providerAccountId: z.string().nullable(),
      accountNumber: z.string().nullable(),
    }),
  ),
});

const updateSchema = z.object({ updated: z.boolean(), reason: z.string().nullable() });
const createSchema = z.object({ name: z.string(), created: z.boolean() });

export type Bank = 'starling' | 'plaid';

export interface BankAccount {
  provider: Bank;
  id: string;
  name: string;
  currency: string;
  mask: string | null;
  /** The Hominem account type to use if one has to be created. */
  accountType: 'checking' | 'savings' | 'credit_card' | 'loan' | 'investment' | 'other';
  /** Whether it's ticked to start with. Loans and investments rarely have transactions. */
  suggested: boolean;
}

type HominemAccount = z.infer<typeof accountsSchema>['accounts'][number];

interface Choice<Value> {
  name: string;
  value: Value;
  checked?: boolean;
}

export interface Prompts {
  pickMany: (message: string, choices: Choice<string>[]) => Promise<string[]>;
  pickOne: (message: string, choices: Choice<string | null>[]) => Promise<string | null>;
  confirm: (message: string) => Promise<boolean>;
}

const terminalPrompts: Prompts = {
  pickMany: (message, choices) => checkbox({ message, choices }),
  pickOne: (message, choices) => select({ message, choices }),
  confirm: (message) => confirm({ message, default: false }),
};

interface LinkDeps {
  bankAccounts: BankAccount[];
  call: (tool: string, args: Record<string, unknown>) => Promise<unknown>;
  prompts: Prompts;
  dryRun: boolean;
  print: (line: string) => void;
}

const BANK_NAMES: Record<Bank, string> = { starling: 'Starling', plaid: 'Plaid' };
/** Picked instead of an account ID to make a new one. */
const CREATE = 'create';

function bankLabel(bank: BankAccount): string {
  const mask = bank.mask ? ` ••${bank.mask}` : '';
  return `${BANK_NAMES[bank.provider]}: ${bank.name}${mask} (${bank.currency}, ${bank.accountType})`;
}

/** A name for a new account that no other account, existing or about to be made, already has. */
function newName(bank: BankAccount, taken: string[]): string {
  const bankName = bank.provider === 'starling' ? `Starling ${bank.name}` : bank.name;
  const base = bank.mask ? `${bankName} ••${bank.mask}` : bankName;
  const used = new Set(taken.map((name) => name.toLowerCase()));
  let name = base;
  for (let copy = 2; used.has(name.toLowerCase()); copy++) name = `${base} (${copy})`;
  return name;
}

function hominemLabel(account: HominemAccount): string {
  return `${account.name} (${account.accountType}, ${account.currencyCode} ${account.balance.toFixed(2)})`;
}

/** Accounts a bank account could take over, with a matching last four digits listed first. */
function candidates(bank: BankAccount, accounts: HominemAccount[]): HominemAccount[] {
  return accounts
    .filter(
      (account) =>
        (account.provider === null || account.provider === bank.provider) &&
        account.providerAccountId === null &&
        account.currencyCode === bank.currency,
    )
    .sort((a, b) => Number(b.accountNumber === bank.mask) - Number(a.accountNumber === bank.mask));
}

/**
 * Pairs bank accounts with Hominem accounts, creating one when you ask for it. It never replaces
 * an existing link.
 */
export async function linkAccounts(deps: LinkDeps): Promise<number> {
  const { bankAccounts, call, prompts, dryRun, print } = deps;
  const { accounts } = accountsSchema.parse(await call('finance_accounts', {}));

  const unlinked: BankAccount[] = [];
  for (const bank of bankAccounts) {
    const linked = accounts.find(
      (account) => account.provider === bank.provider && account.providerAccountId === bank.id,
    );
    if (linked) print(`Already linked: ${bankLabel(bank)} -> ${linked.name}`);
    else unlinked.push(bank);
  }
  if (!unlinked.length) {
    print('Every bank account is linked.');
    return 0;
  }

  const picked = await prompts.pickMany(
    'Which bank accounts do you want to link?',
    unlinked.map((bank) => ({ name: bankLabel(bank), value: bank.id, checked: bank.suggested })),
  );

  // `account` is the one to take over; without it, `name` is the account to create.
  const links: Array<{ bank: BankAccount; account: HominemAccount | null; name: string }> = [];
  for (const bank of unlinked.filter((candidate) => picked.includes(candidate.id))) {
    const open = candidates(bank, accounts).filter(
      (account) => !links.some((link) => link.account?.id === account.id),
    );
    const created = newName(
      bank,
      [...accounts, ...links].map((entry) => entry.name),
    );
    const id = await prompts.pickOne(`Which Hominem account is ${bankLabel(bank)}?`, [
      ...open.map((account) => ({ name: hominemLabel(account), value: account.id })),
      { name: `Create "${created}"`, value: CREATE },
      { name: 'Skip this one', value: null },
    ]);
    const account = open.find((candidate) => candidate.id === id) ?? null;
    if (account || id === CREATE) links.push({ bank, account, name: account?.name ?? created });
  }
  if (!links.length) {
    print('Nothing to link.');
    return 0;
  }

  const save = async ({ bank, account, name }: (typeof links)[number], preview: boolean) => {
    const identity = {
      provider: bank.provider,
      providerAccountId: bank.id,
      ...(bank.mask ? { accountNumber: bank.mask } : {}),
      dryRun: preview,
    };
    if (account) {
      const result = updateSchema.parse(
        await call('finance_account_update', { accountId: account.id, ...identity }),
      );
      if (result.reason) throw new WealthError(`Could not link ${account.name}: ${result.reason}`);
      return;
    }
    const result = createSchema.parse(
      await call('finance_account_create', {
        name,
        currencyCode: bank.currency,
        accountType: bank.accountType,
        ...identity,
      }),
    );
    // The server hands back a same-named account untouched, which wouldn't link anything.
    if (!result.created) {
      throw new WealthError(
        `Could not create "${result.name}": an account with that name exists. Pick it from the list instead.`,
      );
    }
  };

  // Check every pair before writing any, so one refusal doesn't leave you half linked.
  for (const link of links) await save(link, true);
  for (const { bank, account, name } of links) {
    print(`${bankLabel(bank)} -> ${account ? hominemLabel(account) : `new "${name}"`}`);
  }
  if (dryRun) {
    print('Dry run: nothing changed.');
    return 0;
  }
  if (!(await prompts.confirm(`Save ${links.length === 1 ? 'this link' : 'these links'}?`))) {
    print('Nothing changed.');
    return 0;
  }
  for (const link of links) {
    await save(link, false);
    print(`Linked ${link.name}.`);
  }
  print('Next: hominem finance sync --dry-run');
  return 0;
}

function plaidAccountType(type?: string, subtype?: string | null): BankAccount['accountType'] {
  if (type === 'credit') return 'credit_card';
  if (type === 'loan' || type === 'investment') return type;
  if (type !== 'depository') return 'other';
  return ['savings', 'money market', 'cd', 'hsa'].includes(subtype ?? '') ? 'savings' : 'checking';
}

async function fromStarling(): Promise<BankAccount[]> {
  const accounts = await starlingAccounts(starlingConfig());
  return accounts.map((account) => ({
    provider: 'starling',
    id: account.accountUid,
    name: account.name ?? account.accountUid.slice(0, 8),
    currency: account.currency,
    mask: null,
    accountType: 'checking',
    suggested: true,
  }));
}

async function fromPlaid(
  config: NonNullable<ReturnType<typeof plaidConfig>>,
  print: (line: string) => void,
): Promise<BankAccount[]> {
  return (await plaidAccounts(config)).flatMap((account) => {
    const currency = account.balances?.iso_currency_code;
    const name = account.name ?? 'Unnamed';
    if (!currency) {
      print(`Skipped ${name}: Plaid gives no currency for it.`);
      return [];
    }
    const accountType = plaidAccountType(account.type, account.subtype);
    return [
      {
        provider: 'plaid' as const,
        id: account.account_id,
        name,
        currency,
        mask: account.mask ?? null,
        accountType,
        suggested: accountType !== 'loan' && accountType !== 'investment',
      },
    ];
  });
}

/** The accounts at every connected bank, or just the one asked for. */
async function connectedAccounts(
  bank: Bank | undefined,
  print: (line: string) => void,
): Promise<BankAccount[]> {
  const plaid = bank === 'starling' ? undefined : plaidConfig();
  if (bank === 'plaid' && !plaid) {
    throw new WealthError('Connect a bank with `hominem plaid auth` first.');
  }
  const starling = bank === 'starling' || (!bank && Boolean(process.env.STARLING_API_TOKEN));
  if (!starling && !plaid) {
    throw new WealthError(
      'No bank is connected. Set STARLING_API_TOKEN or run `hominem plaid auth`.',
    );
  }
  return [
    ...(starling ? await fromStarling() : []),
    ...(plaid ? await fromPlaid(plaid, print) : []),
  ];
}

export async function link({ bank, dryRun }: { bank?: Bank; dryRun: boolean }): Promise<number> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new WealthError('`finance link` asks questions, so run it in a terminal.');
  }
  applyEnvDefaults();
  const token = await getHominemAccessToken();
  const print = (line: string) => console.log(line);
  const bankAccounts = await connectedAccounts(bank, print);
  const hominem = new HominemMcp({ token: token.access_token, url: `${token.api_url}/api/mcp` });
  try {
    return await linkAccounts({
      bankAccounts,
      call: (tool, args) => hominem.call(tool, args),
      prompts: terminalPrompts,
      dryRun,
      print,
    });
  } catch (error) {
    // Ctrl+C at a prompt.
    if (error instanceof Error && error.name === 'ExitPromptError') {
      console.log('Cancelled.');
      return 130;
    }
    throw error;
  }
}
