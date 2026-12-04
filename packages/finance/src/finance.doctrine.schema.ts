import { z } from 'zod';

const rulePattern = z.string().trim().min(1).max(300);
const doctrineNote = z
  .string()
  .trim()
  .max(1000)
  .optional()
  .describe('Provenance for dated rulings — preserved verbatim, never interpreted.');

const matchModeSchema = z
  .enum(['exact', 'contains', 'startsWith'])
  .default('contains')
  .describe('How the pattern is matched against the normalized merchant name.');

const transferMatchModeSchema = z
  .enum(['exact', 'contains', 'startsWith'])
  .default('exact')
  .describe('Match mode for row-class transfer detection; defaults to exact.');

export const syncDoctrineSchema = z
  .object({
    version: z
      .literal(1)
      .describe('Doctrine shape version — bump only on a breaking shape change.'),
    // Ordered lists: first match wins. Keep operator rules before broader ones
    // (train operators before a generic 'railway' hosting rule, for example).
    merchantRules: z
      .array(
        z.object({
          matchMode: matchModeSchema,
          pattern: rulePattern,
          category: rulePattern,
          note: doctrineNote,
        }),
      )
      .max(5000),
    // Ordered: the first matching rule sets the tag row; lenses may then add to it.
    tagRules: z
      .array(
        z.object({
          matchMode: matchModeSchema,
          pattern: rulePattern,
          tags: z.array(rulePattern).max(100),
          note: doctrineNote,
        }),
      )
      .max(5000),
    // Exact normalized merchant + exact minor-unit amounts: known subscription
    // prices auto-map, every other amount falls through to the merchant rules.
    amountRules: z
      .array(
        z.object({
          merchant: rulePattern.describe('Exact normalized merchant name.'),
          amountMinorUnits: z
            .array(z.number().int())
            .min(1)
            .max(100)
            .describe('Signed minor units (cents/pence) that trigger this rule.'),
          category: rulePattern,
          note: doctrineNote,
        }),
      )
      .max(1000),
    // Row-class detection: matched before merchant rules, filed as Transfers.
    transferMerchants: z
      .array(
        z.object({
          matchMode: transferMatchModeSchema,
          pattern: rulePattern,
          unlessAccountContains: rulePattern.optional(),
          note: doctrineNote,
        }),
      )
      .max(1000),
    // Matched on positive amounts only, filed as Income.
    incomePatterns: z
      .array(
        z.object({
          matchMode: matchModeSchema,
          pattern: rulePattern,
          note: doctrineNote,
        }),
      )
      .max(1000),
    coffeePatterns: z
      .array(rulePattern)
      .max(1000)
      .describe(
        'Coffee/tea substrings; inside the Food category these win over other component tags.',
      ),
    // Category-scoped tag lenses: merchants that historically belonged to an
    // absorbed subcategory keep it as a tag when the row lands in the survivor.
    lenses: z
      .array(
        z.object({
          category: rulePattern,
          matches: z
            .array(
              z.object({
                matchMode: matchModeSchema,
                pattern: rulePattern,
                tag: rulePattern,
              }),
            )
            .max(5000),
        }),
      )
      .max(200),
  })
  .strict();

export const doctrineGetInputSchema = z.object({}).strict();

export const doctrineGetOutputSchema = z.object({
  fingerprint: z.string().nullable(),
  updatedAt: z.string().nullable(),
  doctrine: syncDoctrineSchema.nullable(),
});

export const doctrineImportInputSchema = z
  .object({
    doctrine: syncDoctrineSchema,
    dryRun: z.boolean().default(false).describe('Report the outcome without writing.'),
  })
  .strict();

export const doctrineImportOutputSchema = z.object({
  fingerprint: z
    .string()
    .describe('SHA-256 of the canonical doctrine — computed server-side, never client-supplied.'),
  status: z
    .enum(['created', 'replaced', 'unchanged'])
    .describe(
      'created: first import; replaced: contents changed; unchanged: identical fingerprint.',
    ),
  updatedAt: z
    .string()
    .nullable()
    .describe('Stored timestamp after the write; null on a dry run that would create.'),
  dryRun: z.boolean(),
  ruleCounts: z.object({
    merchantRules: z.number().int().nonnegative(),
    tagRules: z.number().int().nonnegative(),
    amountRules: z.number().int().nonnegative(),
    transferMerchants: z.number().int().nonnegative(),
    incomePatterns: z.number().int().nonnegative(),
    coffeePatterns: z.number().int().nonnegative(),
    lenses: z.number().int().nonnegative(),
  }),
});

const historyWindow = {
  from: z.iso
    .date()
    .optional()
    .describe('Only learn from transactions posted on or after this date. Omit for all history.'),
  minRows: z
    .number()
    .int()
    .min(1)
    .max(100)
    .default(2)
    .describe('Categorized rows a merchant needs before it gets a rule.'),
  minAgreement: z
    .number()
    .min(0.5)
    .max(1)
    .default(0.8)
    .describe('Share of those rows that must agree on one category.'),
};

const ruleTotals = z.object({
  merchantRules: z.number().int().nonnegative(),
  tagRules: z.number().int().nonnegative(),
});

const namedCount = z.object({ name: z.string(), count: z.number().int().nonnegative() });

export const doctrineSuggestInputSchema = z.object(historyWindow).strict();

export const doctrineSuggestOutputSchema = z.object({
  totals: ruleTotals.describe('Every rule found; the lists below show the busiest 100.'),
  merchantRules: z.array(syncDoctrineSchema.shape.merchantRules.element).max(100),
  tagRules: z.array(syncDoctrineSchema.shape.tagRules.element).max(100),
  mixed: z
    .array(
      z.object({
        merchant: z.string(),
        uncategorized: z.number().int().nonnegative(),
        categories: z.array(namedCount),
      }),
    )
    .max(100)
    .describe('Merchants whose history disagrees. Ask the person; do not guess.'),
  unmatched: z
    .array(z.object({ merchant: z.string(), uncategorized: z.number().int().nonnegative() }))
    .max(100)
    .describe('Uncategorized merchants with too little history for a rule.'),
  coverage: z.object({
    uncategorized: z.number().int().nonnegative(),
    coveredNow: z.number().int().nonnegative(),
    coveredWithSuggestions: z.number().int().nonnegative(),
  }),
});

export const doctrineExtendInputSchema = z
  .object({
    ...historyWindow,
    includeSuggestions: z
      .boolean()
      .default(true)
      .describe(
        'Add every rule finance_doctrine_suggest finds for the same history settings. The server recomputes them, so never copy them into merchantRules.',
      ),
    excludeMerchants: z
      .array(rulePattern)
      .max(1000)
      .default([])
      .describe('Suggested merchants to leave out.'),
    merchantRules: syncDoctrineSchema.shape.merchantRules
      .default([])
      .describe('Rules the person chose. They win over suggestions for the same merchant.'),
    tagRules: syncDoctrineSchema.shape.tagRules.default([]),
    dryRun: z.boolean().default(false).describe('Report the outcome without writing.'),
  })
  .strict();

export const doctrineExtendOutputSchema = z.object({
  status: z.enum(['created', 'replaced', 'unchanged']),
  fingerprint: z.string(),
  dryRun: z.boolean(),
  added: ruleTotals,
  shadowed: z
    .array(z.string())
    .max(5000)
    .describe('Chosen patterns an earlier stored rule already answers differently.'),
  ruleCounts: doctrineImportOutputSchema.shape.ruleCounts,
});

export const recategorizeInputSchema = z
  .object({
    from: z.iso.date().optional().describe('First posted date to include.'),
    to: z.iso.date().optional().describe('Last posted date to include.'),
    dryRun: z.boolean().describe('true previews without writing. Always preview first.'),
    sampleLimit: z.number().int().min(0).max(200).default(25),
  })
  .strict();

export const recategorizeOutputSchema = z.object({
  dryRun: z.boolean(),
  hasDoctrine: z.boolean(),
  scanned: z.number().int().nonnegative(),
  matched: z.number().int().nonnegative(),
  updated: z.number().int().nonnegative(),
  tagged: z.number().int().nonnegative(),
  byCategory: z.array(namedCount).max(200),
  unknownCategories: z
    .array(namedCount)
    .max(200)
    .describe('Categories rules name that do not exist. Nothing is filed into them.'),
  sample: z
    .array(
      z.object({
        id: z.string(),
        postedOn: z.string(),
        merchant: z.string(),
        amountCents: z.number().int(),
        currencyCode: z.string(),
        category: z.string(),
      }),
    )
    .max(200),
});

export type SyncDoctrine = z.input<typeof syncDoctrineSchema>;
export type MatchMode = NonNullable<SyncDoctrine['merchantRules'][number]['matchMode']>;
export type DoctrineRule = Pick<
  SyncDoctrine['merchantRules'][number],
  'matchMode' | 'pattern' | 'note'
>;
export type MerchantRule = SyncDoctrine['merchantRules'][number];
export type TagRule = SyncDoctrine['tagRules'][number];
export type AmountRule = SyncDoctrine['amountRules'][number];
export type TransferRule = SyncDoctrine['transferMerchants'][number];
export type IncomePattern = SyncDoctrine['incomePatterns'][number];
export type DoctrineLens = SyncDoctrine['lenses'][number];
