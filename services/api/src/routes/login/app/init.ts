import { z } from 'zod';

const resumeModeSchema = z.enum(['app', 'oauth']);
export type ResumeMode = z.infer<typeof resumeModeSchema>;

export const loginInitSchema = z.object({
  mode: resumeModeSchema,
  resumeQuery: z.string(),
  email: z.string(),
  step: z.enum(['email', 'otp']),
  error: z.string().optional(),
  /** Name of the app the person is signing in to, when they came from one. */
  app: z.string().optional(),
  /** They just signed out; the login page says so. */
  signedOut: z.boolean().optional(),
});

export const consentInitSchema = z.object({
  clientName: z.string(),
  query: z.string(),
  scopes: z.array(z.string()),
  error: z.string().optional(),
});

export const logoutInitSchema = z.object({
  signedOut: z.boolean(),
  /** Where the sign-out POST sends the browser afterwards (already validated server-side). */
  next: z.string().optional(),
});

export const errorInitSchema = z.object({
  description: z.string().optional(),
  error: z.string().optional(),
  mode: resumeModeSchema.optional(),
});

const accountBillingTierSchema = z.enum(['core', 'rhodium', 'iridium']);
const accountBillingActionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('checkout'), tier: accountBillingTierSchema, label: z.string() }),
  z.object({
    kind: z.literal('change'),
    tier: accountBillingTierSchema,
    label: z.string(),
    secondary: z.boolean().optional(),
  }),
  z.object({ kind: z.literal('cancel'), label: z.string() }),
  z.object({ kind: z.literal('note'), text: z.string() }),
]);
const accountBillingCardSchema = z.object({
  key: z.string(),
  name: z.string(),
  price: z.string(),
  period: z.string().optional(),
  meta: z.string(),
  current: z.boolean(),
  tag: z.string().optional(),
  variant: z.enum(['osmium', 'vanadium', 'core', 'rhodium', 'iridium']).optional(),
  seal: z.object({ number: z.string(), symbol: z.string() }).optional(),
  action: accountBillingActionSchema,
});

export const accountBillingInitSchema = z.object({
  title: z.string(),
  cards: z.array(accountBillingCardSchema),
  note: z.string(),
});
export type AccountBillingInit = z.infer<typeof accountBillingInitSchema>;
export type AccountBillingCard = z.infer<typeof accountBillingCardSchema>;

export const settingsInitSchema = z.object({
  user: z.object({ id: z.string(), name: z.string().nullable(), email: z.string().nullable() }),
  loginNextUrl: z.string(),
  /** The credit top-up page for a person in credit mode (docs/prd/top-up.md in Thames), else null. */
  creditUrl: z.string().nullable().default(null),
  /** What is left of their credit, in pence, or null when it could not be read. */
  creditPence: z.number().nullable().default(null),
  /** The signed-in account's current plan card, rendered on the account home. */
  currentPlan: accountBillingCardSchema.nullable().default(null),
  /** Osmium has no other plans, so the account shell hides the Plans link. */
  unlimitedPlan: z.boolean().default(false),
  /** Opened inside the Thames app, which shares this session: no sign out here. */
  embedded: z.boolean().default(false),
  section: z.enum(['account', 'connections', 'data']).default('account'),
});
export type SettingsInit = z.infer<typeof settingsInitSchema>;

export const accountUsageInitSchema = z.object({
  periodStart: z.string(),
  aiUsedPercent: z.number().nullable(),
  aiRemainingPercent: z.number().nullable(),
  mcpUsed: z.number(),
  mcpLimit: z.number().nullable(),
  unlimitedPlan: z.boolean().default(false),
});

export const aiUsageInitSchema = z.object({
  unlimitedPlan: z.boolean().default(false),
});

declare global {
  interface Window {
    __AUTH_INIT__?: unknown;
  }
}

export function readAuthInit<TSchema extends z.ZodType>(schema: TSchema): z.output<TSchema> {
  return schema.parse(window.__AUTH_INIT__);
}
