import {
  doctrineExtendInputSchema,
  doctrineExtendOutputSchema,
  doctrineGetInputSchema,
  doctrineGetOutputSchema,
  doctrineImportInputSchema,
  doctrineImportOutputSchema,
  doctrineSuggestInputSchema,
  doctrineSuggestOutputSchema,
  recategorizeInputSchema,
  recategorizeOutputSchema,
} from '@hominem/finance-services/finance.doctrine.schema';

import {
  extendSyncDoctrine,
  getSyncDoctrine,
  importSyncDoctrine,
  recategorizeWithDoctrine,
  suggestSyncDoctrine,
} from '../../../../application/finance.doctrine.service';
import { defineMcpSlice, defineMcpTool } from '../../../tool-registry';

// The doctrine's lists are bounded by the schema (5000 entries per list); the
// result envelope itself carries no top-level array, so the cap only guards it.
const MAX_DOCTRINE_RESULT = 5000;

export const financeDoctrineSlice = defineMcpSlice({
  name: 'finance.doctrine',
  tools: [
    defineMcpTool(
      {
        name: 'finance_doctrine_get',
        title: 'Finance sync doctrine',
        description:
          'Read the deterministic ingest doctrine: ordered merchant, tag, amount, transfer and income rules plus category tag lenses, applied by external transaction syncs before import. Categories and tags are names, resolved at import time.',
        inputSchema: doctrineGetInputSchema,
        outputSchema: doctrineGetOutputSchema,
        readOnly: true,
        scopes: ['finance:read'],
        resultCap: MAX_DOCTRINE_RESULT,
        guidance: {
          whenToUse:
            'An external sync needs the current categorization rules, or the user asks what the ingest doctrine is.',
          whenNotToUse:
            'Do not use to categorize by hand or to file ledger transactions; use the finance transactions tools.',
          produces: ['merchant rules', 'tag rules', 'category tag lenses'],
        },
      },
      (userId) => getSyncDoctrine(userId),
    ),
    defineMcpTool(
      {
        name: 'finance_doctrine_import',
        title: 'Import finance sync doctrine',
        description:
          'Replace the ingest doctrine wholesale — full replace, no merge. The fingerprint is computed server-side; importing identical contents is a no-op. dryRun reports the outcome without writing.',
        inputSchema: doctrineImportInputSchema,
        outputSchema: doctrineImportOutputSchema,
        readOnly: false,
        scopes: ['finance:write'],
        destructive: false,
        idempotent: true,
        standaloneWrite: true,
        resultCap: 1,
        guidance: {
          whenToUse:
            'Seeding or revising the deterministic rules an external sync applies at ingest.',
          whenNotToUse:
            'Do not use for ledger merchant suggestions; that is the rulings rulebook, not the sync doctrine.',
        },
      },
      (userId, input) => importSyncDoctrine(userId, input),
    ),
    defineMcpTool(
      {
        name: 'finance_doctrine_suggest',
        title: 'Suggest categorization rules from history',
        description:
          'Learn merchant and tag rules from the whole transaction history in one call. Returns proposed rules, merchants whose history disagrees, merchants with too little history, and how many uncategorized transactions the rules would cover. Writes nothing. To preview what saving these rules would add, call finance_doctrine_extend with dryRun true. Never page through transactions to work out rules.',
        inputSchema: doctrineSuggestInputSchema,
        outputSchema: doctrineSuggestOutputSchema,
        readOnly: true,
        scopes: ['finance:read'],
        resultCap: 100,
        guidance: {
          whenToUse:
            'The user wants merchants categorized, asks to set up or improve categorization rules, or asks which merchants lack rules.',
          whenNotToUse: 'Do not use to read the stored rules; use finance_doctrine_get.',
          produces: ['proposed merchant rules', 'mixed merchants', 'coverage'],
        },
      },
      (userId, input) => suggestSyncDoctrine(userId, input),
    ),
    defineMcpTool(
      {
        name: 'finance_doctrine_extend',
        title: 'Add categorization rules',
        description:
          'Append rules to the stored sync doctrine in one call: every rule learned from history (the server recomputes them) plus any the user chose, without re-sending the doctrine. Existing rules stay and keep priority. Changes how future syncs categorize; it does not touch stored transactions. dryRun reports the outcome without writing.',
        inputSchema: doctrineExtendInputSchema,
        outputSchema: doctrineExtendOutputSchema,
        readOnly: false,
        scopes: ['finance:write'],
        destructive: false,
        idempotent: true,
        standaloneWrite: true,
        resultCap: 5000,
        guidance: {
          whenToUse:
            'The user wants the suggested rules saved, or wants to add their own merchant rules.',
          whenNotToUse: 'Do not use to recategorize stored transactions; use finance_recategorize.',
        },
      },
      (userId, input) => extendSyncDoctrine(userId, input),
    ),
    defineMcpTool(
      {
        name: 'finance_recategorize',
        title: 'Categorize old transactions with the rules',
        description:
          'Apply the stored sync doctrine to every uncategorized transaction in one call. Never replaces a category or tags a person set, and never creates categories. Run with dryRun true first and show the result; write only after the user agrees. Never recategorize transactions one at a time.',
        inputSchema: recategorizeInputSchema,
        outputSchema: recategorizeOutputSchema,
        readOnly: false,
        scopes: ['finance:write'],
        destructive: false,
        idempotent: true,
        standaloneWrite: true,
        requiresConfirmation: true,
        resultCap: 200,
        preview: async (userId, input) => {
          const parsed = recategorizeInputSchema.safeParse(input);
          if (!parsed.success) return null;
          const plan = await recategorizeWithDoctrine(userId, {
            ...parsed.data,
            dryRun: true,
            sampleLimit: 10,
          });
          return plan.matched === 0
            ? null
            : { transactionsToCategorize: plan.matched, byCategory: plan.byCategory };
        },
        guidance: {
          whenToUse:
            'The user wants older or already-synced transactions categorized with the current rules.',
          whenNotToUse:
            'Do not use to correct one transaction by hand; use finance_transaction_upsert.',
        },
      },
      (userId, input) => recategorizeWithDoctrine(userId, input),
    ),
  ],
});
