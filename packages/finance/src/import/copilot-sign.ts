import type { CopilotTransactionType, ParsedRow } from './types';

export interface DescriptionAccountSplit {
  sourceAccount: string;
  targetAccount: string;
  csvAccountLabel?: string;
  descriptions: string[];
  alwaysCreditDescriptions?: string[];
}

export interface ResolvedSign {
  amount: string;
  transactionType: 'debit' | 'credit' | 'transfer';
  needsReview: boolean;
  reviewReason: string | null;
}

export function resolveCopilotSign(
  type: CopilotTransactionType | string,
  rawAmount: string,
  options: { forceCredit?: boolean } = {},
): ResolvedSign {
  const absolute = rawAmount.replace(/^-/, '');
  if (options.forceCredit || type === 'income') {
    return { amount: absolute, transactionType: 'credit', needsReview: false, reviewReason: null };
  }
  if (type === 'internal transfer') {
    return {
      amount: `-${absolute}`,
      transactionType: 'transfer',
      needsReview: true,
      reviewReason: 'internal transfer — verify direction before committing',
    };
  }
  if (type === 'regular') {
    return {
      amount: `-${absolute}`,
      transactionType: 'debit',
      needsReview: false,
      reviewReason: null,
    };
  }
  return {
    amount: `-${absolute}`,
    transactionType: 'debit',
    needsReview: true,
    reviewReason: `unrecognized type '${type}' — sign not verified`,
  };
}

export function applyDescriptionSplits(
  rows: ParsedRow[],
  splits: readonly DescriptionAccountSplit[],
): { rows: ParsedRow[]; forcedCreditLines: Set<number> } {
  const forcedCreditLines = new Set<number>();
  const mapped = rows.map((row) => {
    const split = splits.find(
      (candidate) =>
        (candidate.csvAccountLabel ?? candidate.sourceAccount).toLowerCase() ===
          row.account.trim().toLowerCase() &&
        candidate.descriptions.some(
          (description) => description.toLowerCase() === row.name.trim().toLowerCase(),
        ),
    );
    if (!split) return row;
    if (
      (split.alwaysCreditDescriptions ?? []).some(
        (description) => description.toLowerCase() === row.name.trim().toLowerCase(),
      )
    ) {
      forcedCreditLines.add(row.line);
    }
    return { ...row, account: split.targetAccount };
  });
  return { rows: mapped, forcedCreditLines };
}

export function isRecurringActive(value: string | null): boolean {
  const normalized = value?.trim().toLowerCase() ?? '';
  return normalized !== '' && normalized !== 'false';
}

export function ledgerCompositeKey(
  accountId: string,
  postedOn: string | Date,
  amount: string | number,
  description: string | null,
): string {
  const date =
    postedOn instanceof Date ? postedOn.toISOString().slice(0, 10) : postedOn.slice(0, 10);
  const absolute = Math.abs(Number(amount)).toFixed(2);
  return `${accountId}|${date}|${absolute}|${(description ?? '').trim().toLowerCase()}`;
}
