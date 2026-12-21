import { db, sql } from '@hominem/db/core';

import { normalizeMerchant } from './ingest';
import {
  computeSheetExternalId,
  importSheetTransactions,
  normalizeSource,
  validateSheetBatch,
  type SheetImportSummary,
  type SheetTransactionInput,
} from './sheet-import';
import { refreshTransactionMoney } from './transaction-money';

export type ProviderTransactionInput = SheetTransactionInput & { pendingExternalId?: string };

interface StoredRow {
  id: string;
  accountId: string;
  externalId: string | null;
  source: string | null;
  postedOn: string;
  amountCents: number;
  currencyCode: string;
  description: string | null;
  pending: boolean;
  excluded: boolean;
}

interface IncomingRow {
  index: number;
  input: SheetTransactionInput;
  accountId: string;
  externalId: string;
  pendingExternalId?: string;
}

function moneyKey(row: {
  accountId: string;
  postedOn: string;
  amountCents: number;
  currencyCode: string;
}): string {
  return JSON.stringify([row.accountId, row.postedOn, row.amountCents, row.currencyCode]);
}

const NEAR_DAYS = 2;
const FILLER_WORDS = new Set([
  'card',
  'credit',
  'debit',
  'from',
  'online',
  'payment',
  'purchase',
  'the',
  'transfer',
]);

function nameWords(description: string | null): string[] {
  return normalizeMerchant(description)
    .split(' ')
    .filter((word) => word.length >= 3 && !FILLER_WORDS.has(word) && !/^\d+$/.test(word));
}

function shiftDate(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

function nearRows({ input, accountId }: IncomingRow, stored: StoredRow[]): StoredRow[] {
  const words = new Set(nameWords(input.description));
  const distance = (row: StoredRow) =>
    Math.abs(Date.parse(row.postedOn) - Date.parse(input.postedOn));
  return stored
    .filter(
      (row) =>
        isUnclaimed(row) &&
        row.accountId === accountId &&
        row.amountCents === input.amountCents &&
        row.currencyCode === input.currencyCode.toUpperCase() &&
        distance(row) <= NEAR_DAYS * 86_400_000 &&
        nameWords(row.description).some((word) => words.has(word)),
    )
    .sort((a, b) => distance(a) - distance(b));
}

function incomingNaturalId({ input, accountId }: IncomingRow): string {
  return computeSheetExternalId(
    input.postedOn,
    accountId,
    input.description,
    input.amountCents,
    input.currencyCode.toUpperCase(),
  );
}

const RELEASED_PREFIX = 'released:';

function isUnclaimed(row: StoredRow): boolean {
  return (
    row.externalId === null ||
    row.externalId.startsWith('sheet:') ||
    row.externalId.startsWith(RELEASED_PREFIX)
  );
}

export async function releaseProviderIds(userId: string, accountId: string): Promise<void> {
  await db
    .updateTable('app.financeTransactions')
    .set({ externalId: sql<string>`${RELEASED_PREFIX} || ${sql.ref('externalId')}` })
    .where('userId', '=', userId)
    .where('accountId', '=', accountId)
    .where('externalId', 'is not', null)
    .where('externalId', 'not like', 'sheet:%')
    .where('externalId', 'not like', `${RELEASED_PREFIX}%`)
    .execute();
}

async function storedRows(userId: string, incoming: IncomingRow[]): Promise<StoredRow[]> {
  if (!incoming.length) return [];
  const accountIds = [...new Set(incoming.map((row) => row.accountId))];
  const dates = incoming.map((row) => row.input.postedOn).sort();
  const from = shiftDate(dates[0], -NEAR_DAYS);
  const to = shiftDate(dates[dates.length - 1], NEAR_DAYS);
  const externalIds = incoming.flatMap((row) => [
    row.externalId,
    incomingNaturalId(row),
    ...(row.pendingExternalId ? [row.pendingExternalId] : []),
  ]);
  const rows = await db
    .selectFrom('app.financeTransactions')
    .select([
      'id',
      'accountId',
      'externalId',
      'source',
      'postedOn',
      'amount',
      'currencyCode',
      'description',
      'pending',
      'excluded',
    ])
    .where('userId', '=', userId)
    .where('accountId', 'in', accountIds)
    .where((expression) =>
      expression.or([
        expression.and([expression('postedOn', '>=', from), expression('postedOn', '<=', to)]),
        expression('externalId', 'in', externalIds),
      ]),
    )
    .orderBy('id')
    .execute();
  return rows.map((row) => ({
    ...row,
    postedOn: String(row.postedOn).slice(0, 10),
    amountCents: Math.round(Number(row.amount) * 100),
  }));
}

function bankValues({ input }: IncomingRow) {
  return {
    amount: input.amountCents / 100,
    currencyCode: input.currencyCode.toUpperCase(),
    postedOn: input.postedOn,
    pending: input.pending ?? false,
  };
}

function postedWarning({ input }: IncomingRow, stored: StoredRow): string {
  const note = stored.excluded ? ' It is still excluded; include it if it should count.' : '';
  return `Posted: ${input.postedOn} ${stored.description ?? ''} (${input.amountCents} ${input.currencyCode.toUpperCase()}).${note}`;
}

function planMatches(incoming: IncomingRow[], stored: StoredRow[]) {
  const known = new Map<string, StoredRow>();
  const unclaimedByNaturalId = new Map<string, StoredRow[]>();
  const unclaimedByMoney = new Map<string, StoredRow[]>();
  for (const row of stored) {
    if (!isUnclaimed(row)) {
      known.set(JSON.stringify([row.accountId, row.externalId]), row);
      continue;
    }
    const naturalId = computeSheetExternalId(
      row.postedOn,
      row.accountId,
      row.description ?? '',
      row.amountCents,
      row.currencyCode,
    );
    const naturalIds = new Set([naturalId, row.externalId ?? naturalId]);
    for (const [map, key] of [
      ...[...naturalIds].map((id) => [unclaimedByNaturalId, id] as const),
      [unclaimedByMoney, moneyKey(row)] as const,
    ]) {
      const group = map.get(key) ?? [];
      group.push(row);
      map.set(key, group);
    }
  }

  const claimed = new Set<string>();
  const take = (rows: StoredRow[] | undefined, pendingOnly = false) => {
    const row = rows?.find(
      (candidate) => !claimed.has(candidate.id) && (candidate.pending || !pendingOnly),
    );
    if (row) claimed.add(row.id);
    return row;
  };
  const existing: Array<{ incoming: IncomingRow; stored: StoredRow }> = [];
  const adopt: Array<{ incoming: IncomingRow; stored: StoredRow; exact: boolean }> = [];
  const unseen: IncomingRow[] = [];
  const insert: IncomingRow[] = [];
  for (const row of incoming) {
    const match =
      known.get(JSON.stringify([row.accountId, row.externalId])) ??
      (row.pendingExternalId
        ? known.get(JSON.stringify([row.accountId, row.pendingExternalId]))
        : undefined);
    if (match && !claimed.has(match.id)) {
      claimed.add(match.id);
      existing.push({ incoming: row, stored: match });
    } else if (row.input.pending) {
      const twin = take(unclaimedByNaturalId.get(incomingNaturalId(row)), true);
      if (twin) adopt.push({ incoming: row, stored: twin, exact: true });
      else insert.push(row);
    } else unseen.push(row);
  }
  const leftover: IncomingRow[] = [];
  for (const row of unseen) {
    const match = take(unclaimedByNaturalId.get(incomingNaturalId(row)));
    if (match) adopt.push({ incoming: row, stored: match, exact: true });
    else leftover.push(row);
  }
  const unmatched: IncomingRow[] = [];
  for (const row of leftover) {
    const match = take(
      unclaimedByMoney.get(
        moneyKey({
          accountId: row.accountId,
          postedOn: row.input.postedOn,
          amountCents: row.input.amountCents,
          currencyCode: row.input.currencyCode.toUpperCase(),
        }),
      ),
    );
    if (match) adopt.push({ incoming: row, stored: match, exact: false });
    else unmatched.push(row);
  }
  for (const row of unmatched) {
    const match = take(nearRows(row, stored));
    if (match) adopt.push({ incoming: row, stored: match, exact: false });
    else insert.push(row);
  }
  return { existing, adopt, insert };
}

const MAX_CLAIM_ATTEMPTS = 3;

async function claimStoredRow(
  userId: string,
  { incoming, stored }: { incoming: IncomingRow; stored: StoredRow },
): Promise<boolean> {
  const result = await db.transaction().execute(async (trx) => {
    const claimed = await trx
      .updateTable('app.financeTransactions')
      .set({
        externalId: incoming.externalId,
        source: normalizeSource(incoming.input.source),
        ...(stored.pending ? bankValues(incoming) : {}),
      })
      .where('userId', '=', userId)
      .where('id', '=', stored.id)
      .where((expression) =>
        stored.externalId === null
          ? expression('externalId', 'is', null)
          : expression('externalId', '=', stored.externalId),
      )
      .executeTakeFirst();
    if (claimed.numUpdatedRows > 0n) await refreshTransactionMoney([stored.id], trx);
    return claimed;
  });
  return result.numUpdatedRows > 0n;
}

export async function appendProviderTransactions(
  userId: string,
  options: { transactions: ProviderTransactionInput[]; dryRun?: boolean },
): Promise<SheetImportSummary & { warnings: string[] }> {
  const { dryRun = false } = options;
  const transactions = options.transactions.map((input) => {
    const row = { ...input };
    delete row.pendingExternalId;
    return row;
  });
  const { valid, rejected } = await validateSheetBatch(userId, transactions);
  const warnings: string[] = [];
  const identified: IncomingRow[] = [];
  const anonymous: IncomingRow[] = [];
  for (const row of valid) {
    const pendingExternalId = options.transactions[row.index].pendingExternalId;
    if (row.input.externalId?.trim()) identified.push({ ...row, pendingExternalId });
    else if (row.input.pending) {
      warnings.push(
        `Not stored: pending ${row.input.postedOn} ${row.input.description} has no bank ID; it will sync once it posts.`,
      );
    } else anonymous.push(row);
  }
  const plan = planMatches(identified, await storedRows(userId, identified));

  const moving = plan.existing.filter(
    ({ incoming, stored }) =>
      stored.pending &&
      (!incoming.input.pending ||
        incoming.input.amountCents !== stored.amountCents ||
        incoming.input.postedOn !== stored.postedOn),
  );
  const changed = [...plan.existing, ...plan.adopt.filter(({ exact }) => exact)].filter(
    ({ incoming, stored }) =>
      !stored.pending &&
      !incoming.input.pending &&
      (incoming.input.amountCents !== stored.amountCents ||
        incoming.input.currencyCode.toUpperCase() !== stored.currencyCode),
  );
  for (const { incoming, stored } of changed) {
    warnings.push(
      `Kept the stored ${stored.postedOn} ${stored.description ?? ''} (${stored.amountCents} ${stored.currencyCode}); the bank now reports ${incoming.input.amountCents} ${incoming.input.currencyCode.toUpperCase()}.`,
    );
  }
  for (const { incoming, stored, exact } of plan.adopt) {
    if (exact) continue;
    const why =
      stored.postedOn === incoming.input.postedOn
        ? 'same date and amount'
        : `same amount, stored on ${stored.postedOn}`;
    warnings.push(
      `Matched bank transaction ${incoming.input.postedOn} ${incoming.input.description} to the stored row "${stored.description ?? ''}" (${why}); nothing was added.`,
    );
  }

  const summary: SheetImportSummary & { warnings: string[] } = {
    received: transactions.length,
    upserted: plan.existing.length,
    created: 0,
    updated: 0,
    rejected,
    accountsAutoProvisioned: [],
    warnings,
  };

  for (const { incoming, stored } of moving) {
    if (!dryRun) {
      await db.transaction().execute(async (trx) => {
        await trx
          .updateTable('app.financeTransactions')
          .set({ externalId: incoming.externalId, ...bankValues(incoming) })
          .where('userId', '=', userId)
          .where('id', '=', stored.id)
          .where('pending', '=', true)
          .execute();
        await refreshTransactionMoney([stored.id], trx);
      });
    }
    summary.updated += 1;
    if (!incoming.input.pending) warnings.push(postedWarning(incoming, stored));
  }

  const inserts = [...plan.insert, ...anonymous];
  const recordClaim = ({ incoming, stored }: { incoming: IncomingRow; stored: StoredRow }) => {
    summary.updated += 1;
    summary.upserted += 1;
    if (stored.pending && !incoming.input.pending) warnings.push(postedWarning(incoming, stored));
  };
  let lost: IncomingRow[] = [];
  for (const adoption of plan.adopt) {
    if (dryRun) recordClaim(adoption);
    else if (await claimStoredRow(userId, adoption)) recordClaim(adoption);
    else lost.push(adoption.incoming);
  }

  // Another sync can claim a row between our read and our update. Looking again picks the next
  // look-alike row (or finds the bank ID already stored) instead of inserting a duplicate.
  for (let attempt = 1; lost.length && attempt < MAX_CLAIM_ATTEMPTS; attempt++) {
    const retry = planMatches(lost, await storedRows(userId, lost));
    lost = [];
    summary.upserted += retry.existing.length;
    inserts.push(...retry.insert);
    for (const adoption of retry.adopt) {
      if (await claimStoredRow(userId, adoption)) recordClaim(adoption);
      else lost.push(adoption.incoming);
    }
  }
  inserts.push(...lost);

  const pending = dryRun ? anonymous : inserts;
  const appended = await importSheetTransactions(userId, {
    transactions: pending.map((row) => row.input),
    mode: 'append',
    dryRun,
    existingRows: 'keep',
  });
  const planned = dryRun ? plan.insert.length : 0;
  summary.created = planned + appended.created;
  summary.upserted += planned + appended.upserted;
  summary.rejected.push(
    ...appended.rejected.map((row) => ({ ...row, index: pending[row.index].index })),
  );
  return summary;
}

export async function excludeCancelledPending(
  userId: string,
  options: {
    source: 'plaid' | 'starling';
    cancelledIds?: string[];
    missing?: { accountIds: string[]; from: string; to: string; presentIds: string[] };
    dryRun?: boolean;
  },
): Promise<string[]> {
  const { source, cancelledIds = [], missing, dryRun = false } = options;
  if (!cancelledIds.length && !missing?.accountIds.length) return [];
  let query = db
    .selectFrom('app.financeTransactions')
    .select(['id', 'postedOn', 'amount', 'currencyCode', 'description'])
    .where('userId', '=', userId)
    .where('source', '=', source)
    .where('pending', '=', true)
    .where('excluded', '=', false);
  if (missing) {
    query = query
      .where('accountId', 'in', missing.accountIds)
      .where('postedOn', '>=', missing.from)
      .where('postedOn', '<=', missing.to);
    if (missing.presentIds.length) {
      query = query.where('externalId', 'not in', missing.presentIds);
    }
  } else {
    query = query.where('externalId', 'in', cancelledIds);
  }
  const rows = await query.execute();
  if (rows.length && !dryRun) {
    await db
      .updateTable('app.financeTransactions')
      .set({ excluded: true })
      .where('userId', '=', userId)
      .where(
        'id',
        'in',
        rows.map((row) => row.id),
      )
      .execute();
  }
  return rows.map(
    (row) =>
      `Cancelled by the bank: pending ${String(row.postedOn).slice(0, 10)} ${row.description ?? ''} (${Math.round(Number(row.amount) * 100)} ${row.currencyCode}) is now excluded.`,
  );
}

export interface PostedCheck {
  source: 'plaid' | 'starling';
  bankName: string;
  accountIds: string[];
  from: string;
  to: string;
  presentIds: string[];
  ended?: Array<{ id: string; status: string }>;
}

const REPORT_LIMIT = 10;

function shiftDay(day: string, by: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + by);
  return date.toISOString().slice(0, 10);
}

export async function reportChangedPosted(userId: string, check: PostedCheck): Promise<string[]> {
  const from = shiftDay(check.from, 1);
  const to = shiftDay(check.to, -1);
  if (!check.accountIds.length || from > to) return [];
  const rows = await db
    .selectFrom('app.financeTransactions')
    .select(['postedOn', 'amount', 'currencyCode', 'description', 'externalId'])
    .where('userId', '=', userId)
    .where('source', '=', check.source)
    .where('accountId', 'in', check.accountIds)
    .where('pending', '=', false)
    .where('excluded', '=', false)
    .where('postedOn', '>=', from)
    .where('postedOn', '<=', to)
    .orderBy('postedOn')
    .orderBy('amount')
    .execute();
  const present = new Set(check.presentIds);
  const ended = new Map((check.ended ?? []).map((entry) => [entry.id, entry.status]));
  const label = (row: (typeof rows)[number]) =>
    `${String(row.postedOn).slice(0, 10)} ${row.description ?? ''} (${Math.round(Number(row.amount) * 100)} ${row.currencyCode})`;
  const changed: string[] = [];
  const unlisted: string[] = [];
  for (const row of rows) {
    if (row.externalId?.endsWith(':round-up')) continue;
    const status = row.externalId ? ended.get(row.externalId) : undefined;
    if (status) {
      changed.push(
        `${check.bankName} now says ${status}: posted ${label(row)} is still counted. It was left as is; check it.`,
      );
    } else if (!row.externalId || !present.has(row.externalId)) {
      unlisted.push(
        `${check.bankName} does not list posted ${label(row)}: removed, never settled, or never matched to a bank item. It was left as is; check it.`,
      );
    }
  }
  const capped = (messages: string[], what: string) =>
    messages.length > REPORT_LIMIT
      ? [
          ...messages.slice(0, REPORT_LIMIT),
          `...and ${messages.length - REPORT_LIMIT} more ${what} for ${check.bankName}.`,
        ]
      : messages;
  return [
    ...capped(changed, 'posted rows the bank says did not go through'),
    ...capped(unlisted, 'posted rows the bank does not list'),
  ];
}
