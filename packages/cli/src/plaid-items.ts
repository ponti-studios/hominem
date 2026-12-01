// The Plaid banks connected on this machine, one access token each.
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { z } from 'zod';

import { envFilePath } from './env.ts';
import { writeFileAtomic } from './files.ts';

const itemSchema = z.object({
  itemId: z.string().min(1),
  accessToken: z.string().min(1),
  environment: z.enum(['sandbox', 'production']),
  institutionId: z.string().optional(),
  institution: z.string().optional(),
  /** The bank's account IDs, remembered so another bank's rows are never routed to them. */
  accountIds: z.array(z.string()).default([]),
  /** The last four digits of those accounts, to spot the same bank being connected twice. */
  masks: z.array(z.string()).default([]),
});

export type PlaidItem = z.infer<typeof itemSchema>;

/** Next to the env file, so each profile keeps its own banks. */
function itemsPath(): string {
  return join(dirname(envFilePath()), 'plaid_items.json');
}

async function savedItems(): Promise<PlaidItem[]> {
  let raw: string;
  try {
    raw = await readFile(itemsPath(), 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return [];
    throw error;
  }
  return z.array(itemSchema).parse(JSON.parse(raw));
}

/** Every bank connected in this environment. A token set in the env file still counts. */
export async function plaidItems(environment: PlaidItem['environment']): Promise<PlaidItem[]> {
  const saved = (await savedItems()).filter((item) => item.environment === environment);
  const accessToken = process.env.PLAID_ACCESS_TOKEN;
  if (!accessToken || saved.some((item) => item.accessToken === accessToken)) return saved;
  const itemId = process.env.PLAID_ITEM_ID ?? 'env';
  return [{ itemId, accessToken, environment, accountIds: [], masks: [] }, ...saved];
}

/** Adds a bank, or replaces what's saved under the same item ID. Others stay. */
export async function savePlaidItem(item: PlaidItem): Promise<void> {
  const items = await savedItems();
  const index = items.findIndex((other) => other.itemId === item.itemId);
  if (index === -1) items.push(item);
  else items[index] = item;
  await writeFileAtomic(itemsPath(), `${JSON.stringify(items, null, 2)}\n`);
}

/** Forgets a bank connection. */
export async function removePlaidItem(itemId: string): Promise<void> {
  const items = (await savedItems()).filter((item) => item.itemId !== itemId);
  await writeFileAtomic(itemsPath(), `${JSON.stringify(items, null, 2)}\n`);
}

/** What to call a bank in messages. */
export function bankName(item: PlaidItem): string {
  return item.institution ?? `Plaid bank ${item.itemId.slice(0, 8)}`;
}
