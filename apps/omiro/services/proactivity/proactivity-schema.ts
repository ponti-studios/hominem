import type { ProactivityOverview } from '@hominem/rpc/types';
import { z } from 'zod';

const decisionSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('propose'),
    summary: z.string(),
    reason: z.string(),
    nextStep: z.string(),
  }),
  z.object({ kind: z.literal('defer'), reason: z.string(), reevaluateAt: z.string() }),
  z.object({ kind: z.literal('quiet'), reason: z.string() }),
]);

const evaluationSchema = z.object({ goalId: z.string(), decision: decisionSchema });

export const suggestionActionSchema = z.object({
  id: z.string(),
  triggerId: z.string(),
  goalId: z.string(),
  kind: z.enum(['task.create', 'goal.pause', 'finding.snooze']),
  status: z.enum(['applied', 'undone']),
  taskId: z.string().nullable(),
  until: z.string().nullable(),
  appliedAt: z.string(),
  undoneAt: z.string().nullable(),
}) satisfies z.ZodType<ProactivityOverview['actions'][number]>;

export const suggestionsSchema = z.object({
  goals: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      status: z.enum(['active', 'paused', 'achieved']),
      domains: z.array(z.string()),
    }),
  ),
  lastRun: z
    .object({
      triggerId: z.string(),
      processedAt: z.string(),
      evaluations: z.array(evaluationSchema),
    })
    .nullable(),
  actions: z.array(suggestionActionSchema),
  preparedCharges: z.array(
    z.object({ merchant: z.string(), amount: z.number(), charges: z.number() }),
  ),
});

export type SuggestionsOverview = z.infer<typeof suggestionsSchema>;
export type SuggestionAction = z.infer<typeof suggestionActionSchema>;
export type SuggestionActionKind = SuggestionAction['kind'];
export type SuggestionDecision = z.infer<typeof decisionSchema>;
export type PreparedCharge = SuggestionsOverview['preparedCharges'][number];
