import { createHash, randomUUID } from 'node:crypto';

import { db, sql } from '@hominem/db/core';
import type { DbHandle } from '@hominem/db/core';
import { ValidationError } from '@hominem/db/errors';
import { FinanceCategoryRepository } from '@hominem/db/finance';

import { FINANCE_TRANSACTION_ENTITY_TYPE } from './contracts';
import { COPILOT_PROVIDER } from './import/types';
import { refreshTransactionMoney } from './transaction-money';
import { replaceTransactionTags } from './transactions';
import { toNumber } from './utils';

export const SHEET_SOURCE_VALUES = ['plaid', 'starling', 'copilot-money'] as const;
export type SheetSource = (typeof SHEET_SOURCE_VALUES)[number];

export const UNCATEGORIZED_NAME = 'Uncategorized';

export function previewFinanceCategoryId(userId: string, name: string): string {
  const encodedName = Buffer.from(name.trim(), 'utf8').toString('base64url');
  const signature = createHash('sha256')
    .update(`${userId}\0${name.trim().toLowerCase()}`)
    .digest('hex')
    .slice(0, 16);
  return `preview-category:${encodedName}:${signature}`;
}

export function resolvePreviewFinanceCategoryId(
  userId: string,
  id: string,
): { id: string; name: string } | null {
  const match = /^preview-category:([A-Za-z0-9_-]+):([a-f0-9]{16})$/.exec(id);
  if (!match?.[1] || !match[2]) return null;
  try {
    const name = Buffer.from(match[1], 'base64url').toString('utf8').trim();
    if (!name || previewFinanceCategoryId(userId, name) !== id) return null;
    return { id, name };
  } catch {
    return null;
  }
}

export interface SheetTransactionInput {
  postedOn: string;
  /** Sheet Bank label or a Hominem account id (uuid). */
  account: string;
  description: string;
  amountCents: number;
  currencyCode: string;
  category?: string | null;
  tags?: string[];
  notes?: string | null;
  /** Sheet col H — stored independently from notes. */
  orderNumber?: string | null;
  source?: string | null;
  excluded?: boolean;
  recurring?: boolean;
  transactionType?: 'adjustment' | 'debit' | 'credit' | 'transfer' | null;
  /** Not posted by the bank yet. Kept out of money totals until it posts. */
  pending?: boolean;
  /** Other leg of an internal transfer; must exist, be owned, and sit on a different account. */
  counterpartId?: string | null;
  /** Stable provider identity; omitted rows continue using the natural key. */
  externalId?: string | null;
  /**
   * The amount actually charged for a foreign-currency row, in cents of
   * `settledCurrencyCode`. Budgets count a foreign transaction at this amount; with no settled
   * amount there is nothing truthful to count and the row is reported as uncounted.
   */
  settledAmountCents?: number | null;
  settledCurrencyCode?: string | null;
}

export interface SheetImportOptions {
  accountMap?: Record<string, string>;
}

export interface SheetBatchOptions extends SheetImportOptions {
  mode?: 'append' | 'replace';
  dryRun?: boolean;
  /** Explicit confirmation for mode: "replace". */
  iUnderstand?: boolean;
  /** Allow provider rows to update category, tags, and notes on existing transactions. */
  overwriteAnnotations?: boolean;
  /** `keep` makes the import insert-only: rows that already exist are never written. */
  existingRows?: 'update' | 'keep';
}

export type SheetRejectionReason =
  | 'unknown_account'
  | 'currency_mismatch'
  | 'invalid_posted_on'
  | 'invalid_amount'
  | 'invalid_currency'
  | 'invalid_source'
  | 'invalid_description'
  | 'invalid_counterpart'
  | 'unknown_item_key';

export interface SheetImportRowResult {
  index: number;
  ok: boolean;
  id?: string;
  created?: boolean;
  accountId?: string;
  reason?: SheetRejectionReason;
}

export interface SheetImportSummary {
  received: number;
  upserted: number;
  created: number;
  updated: number;
  rejected: Array<{ index: number; reason: SheetRejectionReason; key?: string }>;
  accountsAutoProvisioned: string[];
}

export function normalizeDescription(value: string): string {
  return value.trim().replace(/\s+/gu, ' ').toLowerCase();
}

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

/** Only validated sources count. Anything else is `null`, and the row gets rejected. */
export function normalizeSource(value: string | null | undefined): SheetSource | null {
  const normalized = (value ?? '').trim().toLowerCase();
  return SHEET_SOURCE_VALUES.find((source) => source === normalized) ?? null;
}

function canOverwriteAnnotations(input: SheetTransactionInput, overwriteAnnotations: boolean) {
  return overwriteAnnotations || normalizeSource(input.source) === COPILOT_PROVIDER;
}

/** Who is writing a category, note or tags. */
type AnnotationWriter = 'person' | 'import';

/** Hand edits always win: only a person may replace what a person set. */
function mayReplace(setBy: string | null, writer: AnnotationWriter) {
  return writer === 'person' || setBy !== 'person';
}

/** Re-checks at write time, so a hand edit saved while we were working still wins. */
function unlessHandEdited<T>(
  writer: AnnotationWriter,
  setByColumn: 'categorySetBy' | 'notesSetBy' | 'tagsSetBy',
  column: 'categoryId' | 'notes' | 'categorySetBy' | 'notesSetBy' | 'tagsSetBy',
  value: T,
) {
  if (writer === 'person') return value;
  return sql<T>`case when ${sql.ref(setByColumn)} = 'person' then ${sql.ref(column)} else ${value} end`;
}

function namesCategory(name: string | null | undefined) {
  const trimmed = (name ?? '').trim().toLowerCase();
  return trimmed !== '' && trimmed !== UNCATEGORIZED_NAME.toLowerCase();
}

export function inferTransactionType(
  description: string,
  amountCents: number,
  explicit?: 'adjustment' | 'debit' | 'credit' | 'transfer' | null,
): 'debit' | 'credit' | 'transfer' | 'adjustment' {
  if (
    explicit === 'adjustment' ||
    explicit === 'debit' ||
    explicit === 'credit' ||
    explicit === 'transfer'
  ) {
    return explicit;
  }
  if (/transfer/i.test(description)) return 'transfer';
  if (amountCents > 0) return 'credit';
  if (amountCents < 0) return 'debit';
  // Zero-amount rows are authorizations/placeholders with no direction; `adjustment` is the
  // schema's existing home for a non-directional entry (the column's CHECK allows it).
  return 'adjustment';
}

export function combineNotes(
  notes: string | null | undefined,
  orderNumber: string | null | undefined,
): string | null {
  const parts: string[] = [];
  const trimmedNotes = (notes ?? '').trim();
  if (trimmedNotes) parts.push(trimmedNotes);
  const trimmedOrder = (orderNumber ?? '').trim();
  if (trimmedOrder) parts.push(`Order #: ${trimmedOrder}`);
  if (parts.length === 0) return null;
  return parts.join('\n').slice(0, 2000);
}

/**
 * Read the order number back out of `notes` — there is no order-number column, the write
 * path folds it into notes as an `Order #: <value>` line (see combineNotes). Returns null
 * when the notes carry no order number.
 */
export function extractOrderNumber(notes: string | null | undefined): string | null {
  if (!notes) return null;
  for (const line of notes.split('\n')) {
    const match = /^Order #:\s*(.+)$/.exec(line.trim());
    if (match?.[1]) return match[1].trim();
  }
  return null;
}

export function parseTags(tags: string[] | undefined): string[] {
  if (!tags) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags) {
    for (const piece of String(raw).split(',')) {
      const trimmed = piece.trim();
      if (!trimmed || seen.has(trimmed.toLowerCase())) continue;
      seen.add(trimmed.toLowerCase());
      result.push(trimmed);
    }
  }
  return result;
}

export function computeSheetExternalId(
  postedOn: string,
  accountId: string,
  description: string,
  amountCents: number,
  currencyCode: string,
): string {
  const key = [
    postedOn,
    accountId,
    normalizeDescription(description),
    amountCents,
    currencyCode,
  ].join('|');
  // SHA-256, not the PRD's SHA-1: same internal dedup role, no CodeQL-class
  // weakness, zero interop cost (keys never leave the `sheet:` namespace).
  return `sheet:${createHash('sha256').update(key).digest('hex')}`;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validateRow(input: SheetTransactionInput): SheetRejectionReason | null {
  if (!isIsoDate(input.postedOn)) return 'invalid_posted_on';
  if (!Number.isInteger(input.amountCents)) return 'invalid_amount';
  if (!/^[A-Za-z]{3}$/.test(input.currencyCode ?? '')) return 'invalid_currency';
  if (!normalizeSource(input.source)) return 'invalid_source';
  if (!input.description || !input.description.trim()) return 'invalid_description';
  if (!input.account || !input.account.trim()) return 'unknown_account';
  const hasSettledAmount =
    input.settledAmountCents !== undefined && input.settledAmountCents !== null;
  const hasSettledCurrency =
    input.settledCurrencyCode !== undefined &&
    input.settledCurrencyCode !== null &&
    input.settledCurrencyCode.trim() !== '';
  // A settled amount without a currency (or the reverse) has no truthful meaning.
  if (hasSettledAmount !== hasSettledCurrency) return 'invalid_amount';
  if (
    hasSettledAmount &&
    (!Number.isInteger(input.settledAmountCents) || (input.settledAmountCents ?? 0) < 0)
  ) {
    return 'invalid_amount';
  }
  if (hasSettledCurrency && !/^[A-Za-z]{3}$/.test(input.settledCurrencyCode ?? '')) {
    return 'invalid_currency';
  }
  return null;
}

// Replace arming binds a clean dry run to its exact payload: user → set of
// {fingerprint, accountMap}. A replace consumes the
// matching arm, so every wipe needs a fresh dry run of the same rows with
// the same options. Process-local by design (same-session guard).
const KNOWN_REJECTION_MESSAGES: readonly SheetRejectionReason[] = [
  'unknown_account',
  'currency_mismatch',
  'invalid_posted_on',
  'invalid_amount',
  'invalid_currency',
  'invalid_source',
  'invalid_description',
  'invalid_counterpart',
  'unknown_item_key',
];

/**
 * Classify a write-phase failure: recognized domain reasons are collected
 * per row, anything else (unique-index race, tag insert failure, transient
 * database error) rethrows so the batch fails loudly instead of masquerading
 * as an ordinary data rejection.
 */
export function toSheetRejectionReason(error: unknown): SheetRejectionReason | null {
  const message = error instanceof Error ? error.message : String(error);
  for (const known of KNOWN_REJECTION_MESSAGES) {
    if (known === message) return known;
  }
  return null;
}

export interface ValidatedSheetRow {
  index: number;
  input: SheetTransactionInput;
  accountId: string;
  currencyCode: string;
  externalId: string;
  counterpartId: string | null;
}

export interface SheetBatchValidation {
  valid: ValidatedSheetRow[];
  rejected: Array<{ index: number; reason: SheetRejectionReason; key?: string }>;
}

/**
 * Resolve a transfer counterpart: it must be an owned transaction on a *different* account.
 * Anything else is `invalid_counterpart` — the model holds a link once it is known, it never
 * guesses one.
 */
async function resolveCounterpartId(
  userId: string,
  counterpartId: string,
  accountId: string,
): Promise<string> {
  const target = await db
    .selectFrom('app.financeTransactions')
    .select(['id', 'accountId'])
    .where('id', '=', counterpartId)
    .where('userId', '=', userId)
    .limit(1)
    .executeTakeFirst();
  if (!target || target.accountId === accountId) throw new Error('invalid_counterpart');
  return target.id;
}

/** Validate + resolve a batch with zero writes. Shared by dry runs, the
 * replace pre-wipe check, and the write phase. */
export async function validateSheetBatch(
  userId: string,
  transactions: SheetTransactionInput[],
  accountMap?: Record<string, string>,
): Promise<SheetBatchValidation> {
  const valid: ValidatedSheetRow[] = [];
  const rejected: Array<{ index: number; reason: SheetRejectionReason; key?: string }> = [];
  for (let index = 0; index < transactions.length; index++) {
    const input = transactions[index];
    const unknownKey = Object.keys(input).find((key) => !SHEET_TRANSACTION_KEYS.has(key));
    if (unknownKey) {
      rejected.push({ index, reason: 'unknown_item_key', key: unknownKey });
      continue;
    }
    const invalid = validateRow(input);
    if (invalid) {
      rejected.push({ index, reason: invalid });
      continue;
    }
    const resolved = await resolveAccount(userId, input.account, accountMap);
    if ('reason' in resolved) {
      rejected.push({ index, reason: resolved.reason });
      continue;
    }
    const currencyCode = input.currencyCode.toUpperCase();
    if (!isCurrencyAllowed(currencyCode, resolved)) {
      rejected.push({ index, reason: 'currency_mismatch' });
      continue;
    }
    let counterpartId: string | null = null;
    if (input.counterpartId) {
      try {
        counterpartId = await resolveCounterpartId(userId, input.counterpartId, resolved.accountId);
      } catch {
        rejected.push({ index, reason: 'invalid_counterpart' });
        continue;
      }
    }
    valid.push({
      index,
      input,
      accountId: resolved.accountId,
      currencyCode,
      counterpartId,
      externalId:
        input.externalId?.trim() ||
        computeSheetExternalId(
          input.postedOn,
          resolved.accountId,
          input.description.trim(),
          input.amountCents,
          currencyCode,
        ),
    });
  }
  return { valid, rejected };
}

const SHEET_TRANSACTION_KEYS = new Set([
  'postedOn',
  'account',
  'description',
  'amountCents',
  'currencyCode',
  'category',
  'tags',
  'notes',
  'orderNumber',
  'externalId',
  'source',
  'excluded',
  'recurring',
  'transactionType',
  'pending',
  'counterpartId',
  'settledAmountCents',
  'settledCurrencyCode',
]);

export interface CreateFinanceCategoryResult {
  id: string | null;
  name: string;
  created: boolean;
}

/**
 * Create a finance category, or return the existing one when the name matches
 * case-insensitively — the same identity rule the import's ensure step uses. `dryRun` reports
 * the outcome without writing; a would-be create has no id yet.
 */
export async function createOrGetFinanceCategory(
  userId: string,
  name: string,
  options?: { dryRun?: boolean },
): Promise<CreateFinanceCategoryResult> {
  if (!options?.dryRun) return FinanceCategoryRepository.findOrCreate(db, userId, name);
  const existing = await FinanceCategoryRepository.findByName(db, userId, name);
  if (existing) return { ...existing, created: false };
  const trimmed = name.trim();
  return { id: previewFinanceCategoryId(userId, trimmed), name: trimmed, created: true };
}

/**
 * Resolve a category by id or by case-insensitive name. Exported so the taxonomy merge resolves
 * categories exactly the way create/delete/import do.
 */
export async function resolveFinanceCategory(
  userId: string,
  nameOrId: string,
): Promise<{ id: string; name: string } | null> {
  const trimmed = nameOrId.trim();
  const base = db
    .selectFrom('app.financeCategories')
    .select(['id', 'name'])
    .where('userId', '=', userId);
  const row = UUID_PATTERN.test(trimmed)
    ? await base.where('id', '=', trimmed).limit(1).executeTakeFirst()
    : await base
        .where(sql<string>`lower(name)`, '=', trimmed.toLowerCase())
        .limit(1)
        .executeTakeFirst();
  return row ?? null;
}

/**
 * Category merge lives in `taxonomy.ts` — it is a staged taxonomy operation (preserve tags →
 * repoint rules → merge), not a plain reassignment. `deleteUnusedFinanceCategory` below is the
 * only remaining category mutation here.
 */

export async function deleteUnusedFinanceCategory(
  userId: string,
  nameOrId: string,
): Promise<{
  category: { id: string; name: string } | null;
  referencingCount: number;
  /** Names of automation rules still filing into this category. */
  referencingRules: string[];
  reason: 'category_in_use' | 'category_protected' | 'unknown_category' | null;
}> {
  const category = await resolveFinanceCategory(userId, nameOrId);
  if (!category)
    return {
      category: null,
      referencingCount: 0,
      referencingRules: [],
      reason: 'unknown_category',
    };
  if (category.name.toLowerCase() === UNCATEGORIZED_NAME.toLowerCase()) {
    return {
      category: null,
      referencingCount: 0,
      referencingRules: [],
      reason: 'category_protected',
    };
  }

  return db.transaction().execute(async (trx) => {
    const locked = await trx
      .selectFrom('app.financeCategories')
      .select(['id', 'name'])
      .where('id', '=', category.id)
      .where('userId', '=', userId)
      .forUpdate()
      .executeTakeFirst();
    if (!locked)
      return {
        category: null,
        referencingCount: 0,
        referencingRules: [],
        reason: 'unknown_category',
      };

    const references = await trx
      .selectFrom('app.financeTransactions')
      .select((eb) => eb.fn.countAll<number>().as('count'))
      .where('userId', '=', userId)
      .where('categoryId', '=', category.id)
      .executeTakeFirst();
    const referencingCount = Number(references?.count ?? 0);

    // Rules hold a RESTRICT foreign key, so deleting a category they file into would either
    // lose the automation or fail on the constraint. Refusing with their names lets the caller
    // repoint them (a merge does that for you).
    const rules = await trx
      .selectFrom('app.financeRules')
      .select('name')
      .where('userId', '=', userId)
      .where('actionCategoryId', '=', category.id)
      .orderBy('name', 'asc')
      .execute();
    const referencingRules = rules.map((rule) => rule.name);

    if (referencingCount > 0 || referencingRules.length > 0) {
      return { category: null, referencingCount, referencingRules, reason: 'category_in_use' };
    }

    const deleted = await trx
      .deleteFrom('app.financeCategories')
      .where('id', '=', category.id)
      .where('userId', '=', userId)
      .returning(['id', 'name'])
      .executeTakeFirst();
    return { category: deleted ?? null, referencingCount: 0, referencingRules: [], reason: null };
  });
}

export async function listFinanceCategories(
  userId: string,
): Promise<Array<{ id: string; name: string }>> {
  const rows = await db
    .selectFrom('app.financeCategories')
    .select(['id', 'name'])
    .where('userId', '=', userId)
    .orderBy('name', 'asc')
    .orderBy('id', 'asc')
    .limit(500)
    .execute();
  return rows.map((row) => ({ id: row.id, name: row.name }));
}

export async function ensureTagIds(
  userId: string,
  names: string[],
  executor: DbHandle = db,
): Promise<string[]> {
  const ids: string[] = [];
  for (const name of names) {
    // app.tags is unique on (owner, lower(name)) and on (owner, slug), but a sheet tag
    // arrives with whatever casing the sheet used. Match case-insensitively so "Art" finds
    // the existing "art" instead of attempting an insert that the unique index rejects.
    const existing = await executor
      .selectFrom('app.tags')
      .select('id')
      .where('ownerUserid', '=', userId)
      .where(sql<boolean>`lower(name) = lower(${name})`)
      .limit(1)
      .executeTakeFirst();
    if (existing) {
      ids.push(existing.id);
      continue;
    }
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const path = name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    const inserted = await executor
      .insertInto('app.tags')
      .values({ id: randomUUID(), ownerUserid: userId, name, slug, path })
      .onConflict((oc) => oc.doNothing())
      .returning('id')
      .executeTakeFirst();
    if (inserted) {
      ids.push(inserted.id);
      continue;
    }
    // No row inserted: either unique index already holds this tag — under a different
    // casing, or (via the slug) an equivalent name. Reuse it rather than fail the write.
    const retry = await executor
      .selectFrom('app.tags')
      .select('id')
      .where('ownerUserid', '=', userId)
      .where(sql<boolean>`(lower(name) = lower(${name}) or slug = ${slug})`)
      .limit(1)
      .executeTakeFirstOrThrow();
    ids.push(retry.id);
  }
  return ids;
}

async function resolveAccount(
  userId: string,
  account: string,
  accountMap?: Record<string, string>,
): Promise<
  | { accountId: string; allowedCurrencies: string[]; currencyCode: string; name: string }
  | { reason: SheetRejectionReason }
> {
  const trimmed = account.trim();
  const mapped = accountMap?.[trimmed];
  const candidates: string[] = [];
  if (mapped) candidates.push(mapped);
  if (UUID_PATTERN.test(trimmed)) candidates.push(trimmed);
  for (const id of candidates) {
    const row = await db
      .selectFrom('app.financeAccounts')
      .select(['id', 'allowedCurrencies', 'currencyCode', 'name'])
      .where('id', '=', id)
      .where('userId', '=', userId)
      .limit(1)
      .executeTakeFirst();
    if (row) {
      return {
        accountId: row.id,
        allowedCurrencies: row.allowedCurrencies ?? [],
        currencyCode: row.currencyCode,
        name: row.name,
      };
    }
  }
  if (mapped) {
    const named = await db
      .selectFrom('app.financeAccounts')
      .select(['id', 'allowedCurrencies', 'currencyCode', 'name'])
      .where('userId', '=', userId)
      .where(sql<string>`lower(name)`, '=', mapped.toLowerCase())
      .limit(1)
      .executeTakeFirst();
    if (named) {
      return {
        accountId: named.id,
        allowedCurrencies: named.allowedCurrencies ?? [],
        currencyCode: named.currencyCode,
        name: named.name,
      };
    }
    return { reason: 'unknown_account' };
  }
  const direct = await db
    .selectFrom('app.financeAccounts')
    .select(['id', 'allowedCurrencies', 'currencyCode', 'name'])
    .where('userId', '=', userId)
    .where(sql<string>`lower(name)`, '=', trimmed.toLowerCase())
    .limit(1)
    .executeTakeFirst();
  if (direct) {
    return {
      accountId: direct.id,
      allowedCurrencies: direct.allowedCurrencies ?? [],
      currencyCode: direct.currencyCode,
      name: direct.name,
    };
  }
  return { reason: 'unknown_account' };
}

function isCurrencyAllowed(
  rowCurrency: string,
  account: { currencyCode: string; allowedCurrencies: readonly string[] },
): boolean {
  const allowedCurrencies = new Set(
    [account.currencyCode, ...account.allowedCurrencies].map((currency) => currency.toUpperCase()),
  );
  return allowedCurrencies.has(rowCurrency.toUpperCase());
}

function assertCurrencyAllowed(
  rowCurrency: string,
  resolved: { currencyCode: string; allowedCurrencies: readonly string[] },
): void {
  if (isCurrencyAllowed(rowCurrency, resolved)) return;
  throw new Error('currency_mismatch');
}

async function getTransactionTagIds(transactionId: string, userId: string): Promise<string[]> {
  const result = await db
    .selectFrom('app.tagAssignments as ti')
    .innerJoin('app.tags as tg', (join) =>
      join.onRef('tg.id', '=', 'ti.tagId').on('tg.ownerUserid', '=', userId),
    )
    .select('ti.tagId')
    .where('ti.entityTable', '=', sql<string>`${FINANCE_TRANSACTION_ENTITY_TYPE}::regclass`)
    .where('ti.entityId', '=', transactionId)
    .execute();
  return result.map((row) => row.tagId);
}

/**
 * Mirror a transfer link: the counterpart points back at this row, and a link this row used to
 * hold is cleared from the other side, so re-pointing (or nulling) stays symmetric.
 */
async function applyCounterpartLink(
  userId: string,
  transactionId: string,
  previousCounterpartId: string | null,
  counterpartId: string | null,
): Promise<void> {
  if (previousCounterpartId && previousCounterpartId !== counterpartId) {
    await db
      .updateTable('app.financeTransactions')
      .set({ counterpartId: null })
      .where('id', '=', previousCounterpartId)
      .where('userId', '=', userId)
      .where('counterpartId', '=', transactionId)
      .execute();
  }
  if (counterpartId) {
    await db
      .updateTable('app.financeTransactions')
      .set({ counterpartId: transactionId })
      .where('id', '=', counterpartId)
      .where('userId', '=', userId)
      .execute();
  }
}

export async function linkTransferPair(
  userId: string,
  transactionId: string,
  counterpartId: string,
): Promise<boolean> {
  if (transactionId === counterpartId) return false;
  return db.transaction().execute(async (trx) => {
    const rows = await trx
      .selectFrom('app.financeTransactions')
      .select([
        'id',
        'accountId',
        'amount',
        'currencyCode',
        'postedOn',
        'categoryId',
        'counterpartId',
      ])
      .where('userId', '=', userId)
      .where('id', 'in', [transactionId, counterpartId])
      .orderBy('id')
      .forUpdate()
      .execute();
    if (rows.length !== 2) return false;
    const [first, second] = rows;
    if (
      first.counterpartId ||
      second.counterpartId ||
      first.accountId === second.accountId ||
      first.currencyCode !== second.currencyCode ||
      Math.round(Number(first.amount) * 100) !== -Math.round(Number(second.amount) * 100) ||
      Math.abs(Date.parse(String(first.postedOn)) - Date.parse(String(second.postedOn))) >
        3 * 86_400_000 ||
      !first.categoryId ||
      !second.categoryId
    ) {
      return false;
    }
    const categories = await trx
      .selectFrom('app.financeCategories')
      .select('id')
      .where('userId', '=', userId)
      .where('name', '=', 'Transfers')
      .where('id', 'in', [first.categoryId, second.categoryId])
      .execute();
    if (
      !categories.some((category) => category.id === first.categoryId) ||
      !categories.some((category) => category.id === second.categoryId)
    ) {
      return false;
    }
    await trx
      .updateTable('app.financeTransactions')
      .set({ counterpartId: second.id })
      .where('userId', '=', userId)
      .where('id', '=', first.id)
      .execute();
    await trx
      .updateTable('app.financeTransactions')
      .set({ counterpartId: first.id })
      .where('userId', '=', userId)
      .where('id', '=', second.id)
      .execute();
    return true;
  });
}

/**
 * A bank sync stamps the provider's own ID on rows, so an older natural-key
 * writer can no longer find them by ID. Find them by content instead, or it'd
 * insert the same transaction twice.
 */
async function findProviderTwin(
  userId: string,
  row: {
    accountId: string;
    source: SheetSource;
    postedOn: string;
    amountCents: number;
    currencyCode: string;
    description: string;
  },
): Promise<string | null> {
  // Copilot isn't a bank feed, so there's no provider-ID twin to find.
  if (row.source === COPILOT_PROVIDER) return null;
  const candidates = await db
    .selectFrom('app.financeTransactions')
    .select(['id', 'description'])
    .where('userId', '=', userId)
    .where('accountId', '=', row.accountId)
    .where('source', '=', row.source)
    .where('postedOn', '=', row.postedOn)
    .where('amount', '=', (row.amountCents / 100).toFixed(2))
    .where('currencyCode', '=', row.currencyCode)
    .where('externalId', 'not like', 'sheet:%')
    .execute();
  const description = normalizeDescription(row.description);
  const twin = candidates.find(
    (candidate) => normalizeDescription(candidate.description ?? '') === description,
  );
  return twin?.id ?? null;
}

/** The source of a row that already passed validation. */
function requireSource(input: SheetTransactionInput): SheetSource {
  const source = normalizeSource(input.source);
  if (!source) throw new Error('invalid_source');
  return source;
}

interface UpsertOptions extends SheetImportOptions {
  /** A single upsert is a person's edit unless the caller says it's an import. */
  writer?: AnnotationWriter;
  /** Allow category, tags and notes to change on an existing row. */
  overwriteAnnotations?: boolean;
  existingRows?: 'update' | 'keep';
  conflictRetry?: number;
}

export async function upsertSheetTransaction(
  userId: string,
  input: SheetTransactionInput,
  options: UpsertOptions = {},
): Promise<{ id: string; created: boolean; updated: boolean; accountId: string }> {
  const {
    accountMap,
    writer = 'person',
    overwriteAnnotations = true,
    existingRows = 'update',
    conflictRetry = 0,
  } = options;
  const invalid = validateRow(input);
  if (invalid) throw new Error(invalid);
  const resolved = await resolveAccount(userId, input.account, accountMap);
  if ('reason' in resolved) throw new Error(resolved.reason);
  const currencyCode = input.currencyCode.toUpperCase();
  assertCurrencyAllowed(currencyCode, resolved);

  const counterpartId = input.counterpartId
    ? await resolveCounterpartId(userId, input.counterpartId, resolved.accountId)
    : null;

  const source = requireSource(input);
  const description = input.description.trim();
  const inferredTransactionType = inferTransactionType(
    description,
    input.amountCents,
    input.transactionType,
  );
  const externalId =
    input.externalId?.trim() ||
    computeSheetExternalId(
      input.postedOn,
      resolved.accountId,
      description,
      input.amountCents,
      currencyCode,
    );
  const amount = toNumber(input.amountCents) / 100;

  const identityQuery = db
    .selectFrom('app.financeTransactions')
    .select([
      'id',
      'externalId',
      'categoryId',
      'categorySetBy',
      'counterpartId',
      'excluded',
      'notes',
      'notesSetBy',
      'tagsSetBy',
      'recurring',
      'merchantName',
      'source',
      'transactionType',
      'amount',
      'description',
      'postedOn',
      'currencyCode',
      'pending',
      'orderNumber',
      'settledAmount',
      'settledCurrencyCode',
    ])
    .where('userId', '=', userId);

  let existing = await identityQuery
    .where('externalId', '=', externalId)
    .$if(
      Boolean(input.externalId?.trim()) && !input.externalId?.trim().startsWith('sheet:'),
      (query) => query.where('accountId', '=', resolved.accountId).where('source', '=', source),
    )
    .orderBy(sql<number>`case when source = ${source} then 0 else 1 end`)
    .limit(1)
    .executeTakeFirst();

  if (!existing && input.externalId?.trim() && !externalId.startsWith('sheet:')) {
    const naturalId = computeSheetExternalId(
      input.postedOn,
      resolved.accountId,
      description,
      input.amountCents,
      currencyCode,
    );
    existing = await identityQuery
      .where('externalId', '=', naturalId)
      .where('accountId', '=', resolved.accountId)
      .where('source', '=', source)
      .executeTakeFirst();
  }

  if (existing && existingRows === 'keep') {
    return { id: existing.id, created: false, updated: false, accountId: resolved.accountId };
  }
  if (!existing && externalId.startsWith('sheet:')) {
    const twin = await findProviderTwin(userId, {
      accountId: resolved.accountId,
      source,
      postedOn: input.postedOn,
      amountCents: toNumber(input.amountCents),
      currencyCode,
      description,
    });
    if (twin) return { id: twin, created: false, updated: false, accountId: resolved.accountId };
  }

  const replaces = (setBy: string | null) => overwriteAnnotations && mayReplace(setBy, writer);
  let categoryId = existing?.categoryId ?? null;
  if (!existing || (input.category !== undefined && replaces(existing.categorySetBy))) {
    const name = input.category?.trim() || UNCATEGORIZED_NAME;
    categoryId = (await FinanceCategoryRepository.findOrCreate(db, userId, name)).id;
  }
  const notes =
    input.notes !== undefined && (!existing || replaces(existing.notesSetBy))
      ? input.notes
      : (existing?.notes ?? null);
  const orderNumber =
    input.orderNumber === undefined ? (existing?.orderNumber ?? null) : input.orderNumber;
  const settledAmount =
    input.settledAmountCents === undefined
      ? (existing?.settledAmount ?? null)
      : input.settledAmountCents === null
        ? null
        : input.settledAmountCents / 100;
  const settledCurrencyCode =
    input.settledCurrencyCode === undefined
      ? (existing?.settledCurrencyCode ?? null)
      : input.settledCurrencyCode === null || input.settledCurrencyCode.trim() === ''
        ? null
        : input.settledCurrencyCode.toUpperCase();
  const transactionType =
    input.transactionType === undefined
      ? (existing?.transactionType ?? inferredTransactionType)
      : inferredTransactionType;
  const isSheetIdentity = Boolean(input.externalId?.trim().startsWith('sheet:'));
  const effectiveSource = isSheetIdentity ? (existing?.source ?? source) : source;

  const writesTags = input.tags !== undefined && (!existing || replaces(existing.tagsSetBy));
  const tagIds = writesTags ? await ensureTagIds(userId, parseTags(input.tags)) : [];

  if (existing) {
    const excluded = input.excluded ?? existing.excluded;
    const recurring = input.recurring ?? existing.recurring;
    const pending = input.pending ?? existing.pending;
    const merchantName = existing.description === description ? existing.merchantName : description;
    const currentTagIds = writesTags ? await getTransactionTagIds(existing.id, userId) : [];
    const currentTagSet = new Set(currentTagIds);
    const nextTagSet = writesTags ? new Set(tagIds) : currentTagSet;
    let tagsSame = currentTagSet.size === nextTagSet.size;
    if (tagsSame) {
      for (const id of currentTagSet) {
        if (!nextTagSet.has(id)) {
          tagsSame = false;
          break;
        }
      }
    }
    const mutableSame =
      existing.externalId === externalId &&
      existing.categoryId === categoryId &&
      (existing.counterpartId ?? null) ===
        (input.counterpartId === undefined ? existing.counterpartId : counterpartId) &&
      existing.excluded === excluded &&
      (existing.notes ?? null) === notes &&
      (existing.orderNumber ?? null) === orderNumber &&
      existing.recurring === recurring &&
      existing.source === effectiveSource &&
      existing.merchantName === merchantName &&
      existing.transactionType === transactionType &&
      Number(existing.amount) === amount &&
      existing.description === description &&
      String(existing.postedOn) === input.postedOn &&
      existing.currencyCode === currencyCode &&
      existing.pending === pending &&
      (existing.settledAmount === null
        ? settledAmount === null
        : Number(existing.settledAmount) === settledAmount) &&
      (existing.settledCurrencyCode ?? null) === (settledCurrencyCode ?? null) &&
      tagsSame;
    if (mutableSame) {
      return { id: existing.id, created: false, updated: false, accountId: resolved.accountId };
    }
    // The update locks the row until commit, so a hand edit can't slip in before the tags change.
    await db.transaction().execute(async (trx) => {
      const stored = await trx
        .updateTable('app.financeTransactions')
        .set({
          externalId,
          // Only touch what changed, so an untouched value keeps whoever set it.
          ...(categoryId === existing.categoryId
            ? {}
            : {
                categoryId: unlessHandEdited(writer, 'categorySetBy', 'categoryId', categoryId),
                categorySetBy: unlessHandEdited(writer, 'categorySetBy', 'categorySetBy', writer),
              }),
          ...(notes === (existing.notes ?? null)
            ? {}
            : {
                notes: unlessHandEdited(writer, 'notesSetBy', 'notes', notes),
                notesSetBy: unlessHandEdited(writer, 'notesSetBy', 'notesSetBy', writer),
              }),
          ...(tagsSame
            ? {}
            : { tagsSetBy: unlessHandEdited(writer, 'tagsSetBy', 'tagsSetBy', writer) }),
          counterpartId: input.counterpartId === undefined ? existing.counterpartId : counterpartId,
          excluded,
          orderNumber,
          transactionType,
          merchantName,
          amount,
          description,
          postedOn: input.postedOn,
          currencyCode,
          pending,
          recurring,
          settledAmount,
          settledCurrencyCode,
          source: effectiveSource,
        })
        .where('id', '=', existing.id)
        .where('userId', '=', userId)
        .returning('tagsSetBy')
        .executeTakeFirstOrThrow();
      await refreshTransactionMoney([existing.id], trx);
      if (!tagsSame && mayReplace(stored.tagsSetBy, writer)) {
        await replaceTransactionTags(existing.id, userId, tagIds, trx);
      }
    });
    const nextCounterpartId =
      input.counterpartId === undefined ? existing.counterpartId : counterpartId;
    await applyCounterpartLink(userId, existing.id, existing.counterpartId, nextCounterpartId);
    return { id: existing.id, created: false, updated: true, accountId: resolved.accountId };
  }

  const id = randomUUID();
  try {
    await db.transaction().execute(async (trx) => {
      await trx
        .insertInto('app.financeTransactions')
        .values({
          id,
          userId,
          accountId: resolved.accountId,
          amount,
          transactionType,
          description,
          merchantName: description,
          postedOn: input.postedOn,
          currencyCode,
          pending: input.pending ?? false,
          categoryId,
          categorySetBy: namesCategory(input.category) ? writer : null,
          counterpartId,
          excluded: input.excluded ?? false,
          recurring: input.recurring ?? false,
          notes,
          notesSetBy: notes?.trim() ? writer : null,
          tagsSetBy: tagIds.length ? writer : null,
          orderNumber,
          source,
          externalId,
          settledAmount,
          settledCurrencyCode,
        })
        .execute();
      await refreshTransactionMoney([id], trx);
      if (tagIds.length) await replaceTransactionTags(id, userId, tagIds, trx);
    });
  } catch (error) {
    if (isSheetExternalIdConflict(error)) {
      const raced = await db
        .selectFrom('app.financeTransactions')
        .select('id')
        .where('userId', '=', userId)
        .where('externalId', '=', externalId)
        .$if(!externalId.startsWith('sheet:'), (query) =>
          query.where('accountId', '=', resolved.accountId).where('source', '=', source),
        )
        .executeTakeFirst();
      if (raced && conflictRetry < 1)
        return upsertSheetTransaction(userId, input, {
          ...options,
          conflictRetry: conflictRetry + 1,
        });
      throw new ValidationError('external_id_conflict');
    }
    throw error;
  }
  await applyCounterpartLink(userId, id, null, counterpartId);
  return { id, created: true, updated: false, accountId: resolved.accountId };
}

function isSheetExternalIdConflict(error: unknown): boolean {
  if (
    typeof error !== 'object' ||
    error === null ||
    !('code' in error) ||
    !('constraint' in error)
  ) {
    return false;
  }
  return (
    error.code === '23505' &&
    (error.constraint === 'app_finance_transactions_owner_sheet_external_key' ||
      error.constraint === 'app_finance_transactions_owner_source_external_key' ||
      error.constraint === 'app_finance_transactions_owner_account_source_external_key')
  );
}

// Existing transaction tag names per id, owner-scoped, for the projection.
async function existingTransactionTagNames(
  userId: string,
  ids: readonly string[],
): Promise<Map<string, Set<string>>> {
  const map = new Map<string, Set<string>>();
  if (ids.length === 0) return map;
  const rows = await db
    .selectFrom('app.tagAssignments as ta')
    .innerJoin('app.tags as tg', 'tg.id', 'ta.tagId')
    .select(['ta.entityId', 'tg.name'])
    .where('tg.ownerUserid', '=', userId)
    .where('ta.entityTable', '=', sql<string>`${FINANCE_TRANSACTION_ENTITY_TYPE}::regclass`)
    .where('ta.entityId', 'in', ids)
    .execute();
  for (const row of rows) {
    const set = map.get(row.entityId) ?? new Set<string>();
    set.add(row.name);
    map.set(row.entityId, set);
  }
  return map;
}

// Read-only projection of the create/update split for a dry run, mirroring what the real
// upsert would do: a replace dry run wipes the store first, so every row projects as a
// create; an append dry run counts a row as updated only when it actually changes
// (matching upsertSheetTransaction's mutable-field comparison), and leaves unchanged rows
// out of both counts.
async function projectImportSplit(
  userId: string,
  valid: ValidatedSheetRow[],
  mode: 'append' | 'replace',
  overwriteAnnotations: boolean,
  existingRows: 'update' | 'keep',
): Promise<{ created: number; updated: number }> {
  if (mode === 'replace') return { created: valid.length, updated: 0 };

  const keys = valid.map((row) => ({
    row,
    source: requireSource(row.input),
    externalId: row.externalId,
    naturalId:
      row.input.externalId?.trim() && !row.input.externalId.trim().startsWith('sheet:')
        ? computeSheetExternalId(
            row.input.postedOn,
            row.accountId,
            row.input.description,
            row.input.amountCents,
            row.input.currencyCode.toUpperCase(),
          )
        : null,
    lookupKey: row.input.externalId?.trim()?.startsWith('sheet:')
      ? row.externalId
      : row.input.externalId?.trim()
        ? `${row.accountId}|${requireSource(row.input)}|${row.externalId}`
        : row.externalId,
  }));

  const existing = new Map<
    string,
    {
      id: string;
      externalId: string | null;
      accountId: string;
      source: string | null;
      categoryId: string | null;
      categorySetBy: string | null;
      notesSetBy: string | null;
      tagsSetBy: string | null;
      excluded: boolean;
      notes: string | null;
      recurring: boolean;
      merchantName: string | null;
      orderNumber: string | null;
      transactionType: string;
      amount: number | string;
      description: string | null;
      postedOn: string | Date;
      currencyCode: string;
      settledAmount: number | string | null;
      settledCurrencyCode: string | null;
      pending: boolean;
    }
  >();
  const chunkSize = 250;
  for (let i = 0; i < keys.length; i += chunkSize) {
    const chunk = keys.slice(i, i + chunkSize);
    const rows = await db
      .selectFrom('app.financeTransactions')
      .select([
        'id',
        'accountId',
        'source',
        'externalId',
        'categoryId',
        'categorySetBy',
        'notesSetBy',
        'tagsSetBy',
        'excluded',
        'notes',
        'recurring',
        'merchantName',
        'orderNumber',
        'transactionType',
        'amount',
        'description',
        'postedOn',
        'currencyCode',
        'settledAmount',
        'settledCurrencyCode',
        'pending',
      ])
      .where('userId', '=', userId)
      .where(
        'externalId',
        'in',
        chunk.flatMap((key) =>
          key.naturalId ? [key.externalId, key.naturalId] : [key.externalId],
        ),
      )
      .execute();
    for (const row of rows) {
      if (row.externalId) {
        existing.set(row.externalId, row);
        existing.set(`${row.accountId}|${normalizeSource(row.source)}|${row.externalId}`, row);
      }
    }
  }

  const [categories, existingTags] = await Promise.all([
    listFinanceCategories(userId),
    existingTransactionTagNames(
      userId,
      [...existing.values()].map((row) => row.id),
    ),
  ]);
  const categoryIdByName = new Map(
    categories.map((category) => [category.name.toLowerCase(), category.id]),
  );
  const incomingCategoryId = (name: string | null | undefined) => {
    const target = (name ?? '').trim() || UNCATEGORIZED_NAME;
    return categoryIdByName.get(target.toLowerCase()) ?? null;
  };

  let created = 0;
  let updated = 0;
  for (const key of keys) {
    const found =
      existing.get(key.lookupKey) ??
      (key.naturalId
        ? existing.get(`${key.row.accountId}|${key.source}|${key.naturalId}`)
        : undefined);
    if (!found) {
      const twin =
        key.externalId.startsWith('sheet:') &&
        (await findProviderTwin(userId, {
          accountId: key.row.accountId,
          source: key.source,
          postedOn: key.row.input.postedOn,
          amountCents: toNumber(key.row.input.amountCents),
          currencyCode: key.row.input.currencyCode.trim().toUpperCase(),
          description: key.row.input.description,
        }));
      if (!twin) created += 1;
      continue;
    }
    if (existingRows === 'keep') continue;
    const input = key.row.input;
    const settledAmount =
      input.settledAmountCents === undefined
        ? found.settledAmount
        : input.settledAmountCents === null
          ? null
          : input.settledAmountCents / 100;
    const settledCurrencyCode =
      input.settledCurrencyCode === undefined
        ? found.settledCurrencyCode
        : input.settledCurrencyCode === null || input.settledCurrencyCode.trim() === ''
          ? null
          : input.settledCurrencyCode.toUpperCase();
    const tagNames =
      input.tags === undefined
        ? (existingTags.get(found.id) ?? new Set<string>())
        : new Set(parseTags(input.tags));
    const currentTags = existingTags.get(found.id) ?? new Set<string>();
    const tagsSame =
      tagNames.size === currentTags.size && [...tagNames].every((name) => currentTags.has(name));
    const kept = (setBy: string | null) => !mayReplace(setBy, 'import');
    const annotationsSame =
      !canOverwriteAnnotations(input, overwriteAnnotations) ||
      ((kept(found.categorySetBy) ||
        input.category === undefined ||
        found.categoryId === incomingCategoryId(input.category)) &&
        (kept(found.notesSetBy) ||
          input.notes === undefined ||
          (found.notes ?? null) === input.notes) &&
        (kept(found.tagsSetBy) || tagsSame));
    const unchanged =
      annotationsSame &&
      found.externalId === key.externalId &&
      found.excluded === (input.excluded ?? found.excluded) &&
      found.pending === (input.pending ?? found.pending) &&
      (found.orderNumber ?? null) ===
        (input.orderNumber === undefined ? found.orderNumber : input.orderNumber) &&
      found.recurring === (input.recurring ?? found.recurring) &&
      found.merchantName ===
        (found.description === input.description.trim()
          ? found.merchantName
          : input.description.trim()) &&
      found.transactionType === (input.transactionType ?? found.transactionType) &&
      Number(found.amount) === toNumber(input.amountCents) / 100 &&
      found.description === input.description.trim() &&
      String(found.postedOn).slice(0, 10) === input.postedOn &&
      found.currencyCode === input.currencyCode.trim().toUpperCase() &&
      (found.settledAmount === null
        ? settledAmount === null
        : Number(found.settledAmount) === settledAmount) &&
      found.settledCurrencyCode === settledCurrencyCode &&
      (input.externalId?.trim()?.startsWith('sheet:') ? true : found.source === key.source);
    if (!unchanged) updated += 1;
  }
  return { created, updated };
}

function replaceRefused(count: number) {
  return new ValidationError(
    `mode "replace" refused: ${count} transaction(s) carry hand edits it would delete (nothing was wiped).`,
  );
}

/**
 * Deletes first and checks what came back, all in one transaction. The delete waits for any edit
 * in flight and sees its result, and throwing rolls the whole wipe back.
 */
async function wipeUnlessHandEdited(userId: string) {
  await db.transaction().execute(async (trx) => {
    const deleted = await trx
      .deleteFrom('app.financeTransactions')
      .where('userId', '=', userId)
      .returning(['categorySetBy', 'notesSetBy', 'tagsSetBy'])
      .execute();
    const edited = deleted.filter((row) =>
      [row.categorySetBy, row.notesSetBy, row.tagsSetBy].includes('person'),
    );
    if (edited.length) throw replaceRefused(edited.length);
  });
}

/** The same refusal for a dry run, which mustn't delete anything. */
async function assertNoHandEdits(userId: string) {
  const { count } = await db
    .selectFrom('app.financeTransactions')
    .select((expression) => expression.fn.countAll<string>().as('count'))
    .where('userId', '=', userId)
    .where((expression) =>
      expression.or([
        expression('categorySetBy', '=', 'person'),
        expression('notesSetBy', '=', 'person'),
        expression('tagsSetBy', '=', 'person'),
      ]),
    )
    .executeTakeFirstOrThrow();
  if (Number(count) > 0) {
    throw replaceRefused(Number(count));
  }
}

export async function importSheetTransactions(
  userId: string,
  options: SheetBatchOptions & { transactions: SheetTransactionInput[] },
): Promise<SheetImportSummary> {
  const {
    transactions,
    mode = 'append',
    dryRun = false,
    accountMap,
    iUnderstand = false,
    overwriteAnnotations = false,
    existingRows = 'update',
  } = options;
  const summary: SheetImportSummary = {
    received: transactions.length,
    upserted: 0,
    created: 0,
    updated: 0,
    rejected: [],
    accountsAutoProvisioned: [],
  };

  // Phase 1 validates everything before any write, so a replace never wipes
  // and then discovers rejections.
  const { valid, rejected } = await validateSheetBatch(userId, transactions, accountMap);
  summary.rejected.push(...rejected);

  if (dryRun) {
    if (mode === 'replace') await assertNoHandEdits(userId);
    summary.upserted += valid.length;
    const split = await projectImportSplit(userId, valid, mode, overwriteAnnotations, existingRows);
    summary.created = split.created;
    summary.updated = split.updated;
    return summary;
  }

  // Replace wipes the caller's transactions before inserting. It is gated on the explicit
  // confirmation (iUnderstand) and on the payload being fully valid — the batch was
  // validated above, so a replace can never wipe and then discover rejections. There is no
  // in-process dry-run "arm": that state did not survive a restart (it silently made
  // replace unusable after any deploy), and the inline validation is the guarantee it
  // provided.
  if (mode === 'replace') {
    if (!iUnderstand) {
      throw new ValidationError('mode "replace" requires iUnderstand: true.');
    }
    if (rejected.length > 0) {
      throw new ValidationError(
        `mode "replace" refused: ${rejected.length} row(s) would be rejected; fix them and retry (nothing was wiped).`,
      );
    }
    await wipeUnlessHandEdited(userId);
  }

  for (const row of valid) {
    try {
      const result = await upsertSheetTransaction(userId, row.input, {
        accountMap,
        writer: 'import',
        overwriteAnnotations: canOverwriteAnnotations(row.input, overwriteAnnotations),
        existingRows,
      });
      summary.upserted += 1;
      if (result.created) summary.created += 1;
      else if (result.updated) summary.updated += 1;
    } catch (error) {
      const reason = toSheetRejectionReason(error);
      if (!reason) throw error;
      summary.rejected.push({ index: row.index, reason });
    }
  }
  return summary;
}
