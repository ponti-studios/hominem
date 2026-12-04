import { createHash } from 'node:crypto';

import { db } from '@hominem/db/core';
import { FinanceDoctrineRepository } from '@hominem/db/finance';
import {
  categorize,
  EMPTY_DOCTRINE,
  normalizeMerchant,
  recategorizeTransactions,
  suggestDoctrineRules,
} from '@hominem/finance-services';
import {
  doctrineExtendInputSchema,
  doctrineImportInputSchema,
  doctrineSuggestInputSchema,
  recategorizeInputSchema,
  syncDoctrineSchema,
} from '@hominem/finance-services/finance.doctrine.schema';

/**
 * Fingerprints the canonical doctrine. Zod parsing normalizes the contents
 * (defaults applied, trims run), and the parsed object's key order follows the
 * schema, so identical logical doctrine always hashes identically.
 */
function doctrineFingerprint(doctrine: unknown): string {
  return createHash('sha256').update(JSON.stringify(doctrine)).digest('hex');
}

export async function getSyncDoctrine(userId: string) {
  const row = await FinanceDoctrineRepository.findLatest(db, userId);
  if (!row) return { fingerprint: null, updatedAt: null, doctrine: null };
  return {
    fingerprint: row.fingerprint,
    updatedAt: row.updatedAt,
    doctrine: syncDoctrineSchema.parse(row.contents),
  };
}

export async function importSyncDoctrine(userId: string, input: unknown) {
  const parsed = doctrineImportInputSchema.parse(input);
  const fingerprint = doctrineFingerprint(parsed.doctrine);
  const existing = await FinanceDoctrineRepository.findLatest(db, userId);

  const ruleCounts = {
    merchantRules: parsed.doctrine.merchantRules.length,
    tagRules: parsed.doctrine.tagRules.length,
    amountRules: parsed.doctrine.amountRules.length,
    transferMerchants: parsed.doctrine.transferMerchants.length,
    incomePatterns: parsed.doctrine.incomePatterns.length,
    coffeePatterns: parsed.doctrine.coffeePatterns.length,
    lenses: parsed.doctrine.lenses.length,
  };

  if (!existing) {
    if (parsed.dryRun) {
      return { fingerprint, status: 'created' as const, updatedAt: null, dryRun: true, ruleCounts };
    }
    const saved = await FinanceDoctrineRepository.upsert(db, userId, fingerprint, parsed.doctrine);
    return {
      fingerprint,
      status: 'created' as const,
      updatedAt: saved.updatedAt,
      dryRun: false,
      ruleCounts,
    };
  }

  if (existing.fingerprint === fingerprint) {
    return {
      fingerprint,
      status: 'unchanged' as const,
      updatedAt: existing.updatedAt,
      // Nothing would be written either way; echo the requested mode.
      dryRun: parsed.dryRun,
      ruleCounts,
    };
  }

  if (parsed.dryRun) {
    return {
      fingerprint,
      status: 'replaced' as const,
      updatedAt: existing.updatedAt,
      dryRun: true,
      ruleCounts,
    };
  }

  const saved = await FinanceDoctrineRepository.upsert(db, userId, fingerprint, parsed.doctrine);
  return {
    fingerprint,
    status: 'replaced' as const,
    updatedAt: saved.updatedAt,
    dryRun: false,
    ruleCounts,
  };
}

const emptyDoctrine = () => syncDoctrineSchema.parse(EMPTY_DOCTRINE);

export async function suggestSyncDoctrine(userId: string, input: unknown) {
  const options = doctrineSuggestInputSchema.parse(input);
  const { doctrine } = await getSyncDoctrine(userId);
  const found = await suggestDoctrineRules(userId, doctrine ?? emptyDoctrine(), options);
  return {
    totals: { merchantRules: found.merchantRules.length, tagRules: found.tagRules.length },
    merchantRules: found.merchantRules.slice(0, 100),
    tagRules: found.tagRules.slice(0, 100),
    mixed: found.mixed.slice(0, 100),
    unmatched: found.unmatched.slice(0, 100),
    coverage: found.coverage,
  };
}

/** Appends to the stored doctrine, so nobody has to send the whole thing back to add a rule. */
export async function extendSyncDoctrine(userId: string, input: unknown) {
  const options = doctrineExtendInputSchema.parse(input);
  const current = (await getSyncDoctrine(userId)).doctrine ?? emptyDoctrine();
  const suggested = options.includeSuggestions
    ? await suggestDoctrineRules(userId, current, options)
    : { merchantRules: [], tagRules: [] };
  const excluded = new Set(options.excludeMerchants.map(normalizeMerchant));
  const append = <Rule extends { matchMode?: string; pattern: string }>(
    stored: Rule[],
    chosen: Rule[],
    learned: Rule[],
  ) => {
    const key = (rule: Rule) => JSON.stringify([rule.matchMode, normalizeMerchant(rule.pattern)]);
    const seen = new Set(stored.map(key));
    const keep = [
      ...chosen,
      ...learned.filter((rule) => !excluded.has(normalizeMerchant(rule.pattern))),
    ].filter((rule) => {
      if (seen.has(key(rule))) return false;
      seen.add(key(rule));
      return true;
    });
    return { all: [...stored, ...keep], added: keep.length };
  };
  const merchants = append(current.merchantRules, options.merchantRules, suggested.merchantRules);
  const tags = append(current.tagRules, options.tagRules, suggested.tagRules);
  const shadowed = options.merchantRules
    .filter((rule) => {
      const answer = categorize(rule.pattern, null, current);
      return answer !== '' && answer !== rule.category;
    })
    .map((rule) => rule.pattern);
  const saved = await importSyncDoctrine(userId, {
    doctrine: { ...current, merchantRules: merchants.all, tagRules: tags.all },
    dryRun: options.dryRun,
  });
  return {
    status: saved.status,
    fingerprint: saved.fingerprint,
    dryRun: saved.dryRun,
    added: { merchantRules: merchants.added, tagRules: tags.added },
    shadowed,
    ruleCounts: saved.ruleCounts,
  };
}

export async function recategorizeWithDoctrine(userId: string, input: unknown) {
  const options = recategorizeInputSchema.parse(input);
  const { doctrine } = await getSyncDoctrine(userId);
  const result = await recategorizeTransactions(userId, doctrine ?? emptyDoctrine(), options);
  return {
    dryRun: options.dryRun,
    hasDoctrine: doctrine !== null,
    ...result,
    byCategory: result.byCategory.slice(0, 200),
    unknownCategories: result.unknownCategories.slice(0, 200),
  };
}
