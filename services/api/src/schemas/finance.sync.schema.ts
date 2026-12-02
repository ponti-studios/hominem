import {
  plaidBodySchema,
  starlingFeedSchema,
  syncRowSchema,
} from '@hominem/finance-services/ingest';
import { z } from 'zod';

import { financeTransactionsImportOutputSchema } from './finance.schema';

/**
 * What each bank's whole pull said, sent once with the last call of a sync, after every batch has
 * landed. The server checks the posted rows it holds against it, and only reports.
 */
const bankCheckSchema = z.object({
  starling: z
    .object({
      /** Starling account IDs whose whole pull (main feed and every space) was read. */
      accounts: z.array(z.string()).max(50),
      present_ids: z.array(z.string()).max(20_000),
      /** Listed items the bank says didn't go through. */
      ended: z
        .array(z.object({ id: z.string(), status: z.string() }))
        .max(5_000)
        .default([]),
    })
    .optional(),
  plaid: z
    .array(
      z.object({
        since: z.iso.date(),
        accounts: z
          .array(z.object({ account_id: z.string(), mask: z.string().optional() }))
          .max(200),
        present_ids: z.array(z.string()).max(20_000),
        shared_masks: z.array(z.string()).default([]),
      }),
    )
    .max(50)
    .optional(),
});

export const financeSyncInputSchema = z
  .object({
    starling: z.array(starlingFeedSchema).max(1000).default([]),
    plaid: plaidBodySchema.optional(),
    windows: z.object({
      starling_since: z.iso.date(),
      plaid_since: z.iso.date(),
      until: z.iso.date(),
    }),
    dryRun: z.boolean().default(false),
    linkTransfers: z.boolean().default(true),
    bank_check: bankCheckSchema.optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.starling.reduce((count, feed) => count + feed.feedItems.length, 0) +
        (value.plaid?.transactions?.length ?? 0) >
      1000
    ) {
      context.addIssue({
        code: 'custom',
        message: 'A sync may contain at most 1000 provider transactions.',
      });
    }
    if (
      value.windows.starling_since > value.windows.until ||
      value.windows.plaid_since > value.windows.until
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Sync windows must end on or after their start.',
      });
    }
  });

export const financeSyncOutputSchema = financeTransactionsImportOutputSchema.extend({
  ok: z.boolean(),
  added: z.number().int().nonnegative(),
  by_source: z.record(z.string(), z.number().int().nonnegative()),
  held: z.array(syncRowSchema),
  new_labels: z.array(z.string()),
  unmapped: z.array(
    z.object({
      date: z.string(),
      account: z.string(),
      description: z.string(),
      amount: z.number(),
    }),
  ),
  linked: z.array(z.string()),
  windows: financeSyncInputSchema.shape.windows,
  watermarks: z.object({
    starling_max: z.string().nullable(),
    plaid_max: z.string().nullable(),
  }),
  warnings: z.array(z.string()),
});
