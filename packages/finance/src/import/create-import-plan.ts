import { createHash } from 'node:crypto';

import { isRecurringActive, ledgerCompositeKey, resolveCopilotSign } from './copilot-sign';
import { accountTempKey } from './resolve-copilot-accounts';
import {
  COPILOT_PROVIDER,
  type AccountResolution,
  type AccountResolutionFailure,
  type AccountMapping,
  type ImportPlan,
  type ParsedRow,
  type PlannedTransaction,
} from './types';

function normalized(value: string | null): string {
  return value?.trim().toLowerCase().replace(/\s+/gu, ' ') ?? '';
}

function normalizedRowKey(row: ParsedRow): string {
  return JSON.stringify({
    date: row.date,
    name: normalized(row.name),
    amount: row.amount,
    status: row.status,
    category: normalized(row.category),
    parentCategory: normalized(row.parentCategory),
    excluded: row.excluded,
    tags: row.tags.map(normalized).sort(),
    type: row.type,
    note: normalized(row.note),
    recurring: normalized(row.recurring),
  });
}

function hash(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export interface CreateImportPlanOptions {
  forcedCreditLines?: ReadonlySet<number>;
  existingCompositeKeys?: ReadonlySet<string>;
}

export function createCopilotImportPlan(
  rows: ParsedRow[],
  resolution: AccountResolution,
  existingExternalIds: ReadonlySet<string> = new Set(),
  options: CreateImportPlanOptions = {},
): ImportPlan {
  const groupsByKey = new Map(resolution.groups.map((group) => [group.groupKey, group]));
  const unresolvedGroups: AccountResolutionFailure[] = resolution.groups
    .filter((group) => group.unresolved)
    .map((group) => ({
      groupKey: group.groupKey,
      rowIndexes: group.rowIndexes,
      reason: 'Account mapping requires confirmation',
    }));

  const occurrences = new Map<string, number>();
  const transactions: PlannedTransaction[] = [];
  const rowIdsByBaseKey = new Map<string, string[]>();
  const workingExternalIds = new Set(existingExternalIds);

  rows.forEach((row) => {
    const group = groupsByKey.get([normalized(row.account), normalized(row.accountMask)].join('|'));
    if (!group) return;

    const baseKey = `${group.importKey}|${normalizedRowKey(row)}`;
    const occurrence = (occurrences.get(baseKey) ?? 0) + 1;
    occurrences.set(baseKey, occurrence);
    const rowId = hash(`${baseKey}|${occurrence}`);
    const externalId = hash(`${COPILOT_PROVIDER}|${rowId}`);
    const rowIds = rowIdsByBaseKey.get(baseKey) ?? [];
    rowIds.push(rowId);
    rowIdsByBaseKey.set(baseKey, rowIds);

    const { amount, transactionType, needsReview, reviewReason } = resolveCopilotSign(
      row.type,
      row.amount,
      { forceCredit: options.forcedCreditLines?.has(row.line) },
    );
    const selectedByExternalId = !workingExternalIds.has(externalId);
    const ledgerDuplicate =
      selectedByExternalId &&
      group.matchedAccountId !== null &&
      (options.existingCompositeKeys?.has(
        ledgerCompositeKey(group.matchedAccountId, row.date, amount, row.name),
      ) ??
        false);
    const transaction: PlannedTransaction = {
      rowId,
      line: row.line,
      groupKey: group.groupKey,
      accountImportKey: group.importKey,
      accountId: group.matchedAccountId,
      accountTempKey: group.matchedAccountId ? null : accountTempKey(group.importKey),
      externalId,
      selected: selectedByExternalId && !ledgerDuplicate,
      ledgerDuplicate,
      amount,
      postedOn: row.date,
      description: row.name,
      merchantName: row.name,
      transactionType,
      needsReview,
      reviewReason,
      recurring: isRecurringActive(row.recurring),
      pending: row.status === 'pending',
      excluded: row.excluded,
      notes: row.note,
      category: row.category,
      parentCategory: row.parentCategory,
      tags: row.tags,
      providerPayload: row.raw,
    };
    if (transaction.selected) workingExternalIds.add(externalId);
    transactions.push(transaction);
  });

  const duplicateCandidateRowIds = [...rowIdsByBaseKey.values()]
    .filter((rowIds) => rowIds.length > 1)
    .flat();

  const selected = transactions.filter((transaction) => transaction.selected).length;
  const needsReview = transactions.filter(
    (transaction) => transaction.selected && transaction.needsReview,
  ).length;
  return {
    source: COPILOT_PROVIDER,
    accountGroups: resolution.groups,
    transactions,
    accountsToCreate: resolution.accountsToCreate,
    unresolvedGroups,
    duplicateCandidateRowIds,
    invalidRows: [],
    stats: {
      total: rows.length,
      selected,
      skipped: transactions.length - selected,
      invalid: 0,
      unresolved: unresolvedGroups.reduce((count, group) => count + group.rowIndexes.length, 0),
      needsReview,
    },
  };
}

export function updatePlanSelection(
  plan: ImportPlan,
  selectedRowIds: ReadonlySet<string>,
): ImportPlan {
  const transactions = plan.transactions.map((transaction) => ({
    ...transaction,
    selected: selectedRowIds.has(transaction.rowId),
    ledgerDuplicate: transaction.ledgerDuplicate && !selectedRowIds.has(transaction.rowId),
  }));
  const selected = transactions.filter((transaction) => transaction.selected).length;
  return {
    ...plan,
    transactions,
    stats: {
      ...plan.stats,
      selected,
      skipped: transactions.length - selected,
      needsReview: transactions.filter(
        (transaction) => transaction.selected && transaction.needsReview,
      ).length,
    },
  };
}

export function applyAccountMappingsToPlan(
  plan: ImportPlan,
  mappings: readonly AccountMapping[],
): ImportPlan {
  const mappingByGroup = new Map(mappings.map((mapping) => [mapping.groupKey, mapping]));
  const unresolvedKeys = new Set(plan.unresolvedGroups.map((group) => group.groupKey));

  for (const groupKey of unresolvedKeys) {
    const mapping = mappingByGroup.get(groupKey);
    if (!mapping || (!mapping.accountId && !mapping.createNew)) {
      throw new Error(`Missing account mapping for group ${groupKey}`);
    }
    if (mapping.accountId && mapping.createNew) {
      throw new Error(`Account mapping cannot select an existing and new account together`);
    }
  }

  const transactions = plan.transactions.map((transaction) => {
    const mapping = mappingByGroup.get(transaction.groupKey);
    if (!mapping) return transaction;
    return mapping.accountId
      ? { ...transaction, accountId: mapping.accountId, accountTempKey: null }
      : transaction;
  });

  const accountsToCreate = plan.accountsToCreate.filter((draft) => {
    const mapping = mappingByGroup.get(draft.groupKey);
    return !mapping?.accountId;
  });

  return {
    ...plan,
    accountsToCreate,
    transactions,
    unresolvedGroups: [],
    stats: { ...plan.stats, unresolved: 0 },
  };
}
