import { db } from '@hominem/db/core';
import { FinanceRulingRepository } from '@hominem/db/finance';

import {
  rulingRulebookImportInputSchema,
  rulingRulebookSchema,
} from '../schemas/finance.rulings.schema';

/** The caller's latest rulebook, which Transactions reads to suggest a category by merchant. */
export async function getCurrentRulebook(userId: string) {
  const stored = await FinanceRulingRepository.latestRulebook(db, userId);
  return { rulebook: stored ? rulingRulebookSchema.parse(stored.contents) : null };
}

/** Save a caller-owned reference taxonomy. */
export async function importReferenceRulebook(userId: string, input: unknown) {
  const parsed = rulingRulebookImportInputSchema.parse(input);
  const id = await FinanceRulingRepository.saveReferenceRulebook(
    db,
    userId,
    parsed.fingerprint,
    parsed.rulebook,
  );
  return { id, fingerprint: parsed.fingerprint };
}
