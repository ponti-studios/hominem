/**
 * Billing rules: the current offers and legacy subscription tiers, what each grants, and when a
 * paid subscription stops granting access. Pure functions only. Stripe calls and the database live
 * in billing.service.ts and billing.store.ts, so every rule here is testable on its own.
 *
 * Plans: free Taster, paid Core, Rhodium and Iridium, assigned Osmium, plus retired AI and Founding
 * Core that stay valid for existing records only. Prices and allowances come from the "Hominem -
 * Paid Tier Plan" sheet: change them against that sheet, here (TIER_PRICES_PENCE and
 * DEFAULT_BILLING_CONFIG) in one commit, and never infer a price from a Stripe dashboard value.
 *
 * Access is derived from records, never from the request:
 * - An active row in app.billing_memberships is Osmium and beats any Stripe state. Granting Osmium
 *   cancels an active Stripe subscription first, and webhooks cannot replace the membership.
 * - Otherwise app.billing_subscriptions: `active` or `trialing` inside current_period_end grants the
 *   paid plan; `cancel_at_period_end` keeps access to the period end; anything else (past_due,
 *   unpaid, canceled, incomplete, paused) is Taster at once. `planFor` is the single answer to what
 *   a subscription grants now. Never let a cancel, lapse or failed payment keep plan and access.
 * - Stripe state is one row per person, so a new subscription overwrites the old one.
 *
 * A plan is limited by volume, never by domain: every plan reaches every skill. Counters are UTC
 * calendar months in app.billing_usage_events. `chat` is one row per message, counted at generation
 * start (chat-generation-commands.ts). `skill` is one row per MCP tool call (mcp/server.ts). Taster
 * has message and MCP caps; paid tiers are token-metered with a user-visible allowance and a hidden
 * provider-spend guard that is never shown; Osmium is unlimited but still recorded. Enforce a tier
 * where the work starts, not in the UI: the billing page shows usage and does not decide access.
 *
 * Stripe: Checkout resolves active catalog Prices by lookup key (hominem_core_monthly,
 * hominem_rhodium_monthly, hominem_iridium_monthly, legacy hominem_founding_core_monthly). A Price
 * must match the tier amount, GBP, monthly interval, tax_behavior=inclusive and its tier/plan
 * metadata, or billing fails closed. It never creates an inline Price. Moving to a new price means
 * a replacement Price on the same lookup key, not editing the old one (Stripe cannot change tax
 * behaviour), and subscribers are never bulk-migrated. New subscription Checkouts use Managed
 * Payments (`managed_payments[enabled]`, API version in stripe.ts) and must not pass parameters it
 * controls (automatic_tax, tax_id_collection, payment method settings). Credit top-ups stay outside
 * it. Webhook /webhooks/stripe/billing verifies Stripe-Signature on the raw body and is the only
 * writer of account state; subscription metadata carries user_id, tier and founding.
 */
import type { BillingSubscriptionRecord, BillingTier, BillingUsageKind } from '@hominem/db/billing';

export type { BillingTier, BillingUsageKind };

/** The plan a person is actually on. Taster is the absence of a live paid subscription. */
export type Plan = 'taster' | 'core' | 'ai' | 'founding_core' | 'rhodium' | 'iridium' | 'osmium';

/** Current offer prices plus legacy prices needed to preserve stored subscription terms. */
export const TIER_PRICES_PENCE = {
  taster: 0,
  core: 999,
  ai: 1999,
  rhodium: 1999,
  iridium: 3999,
  founding_core: 799,
  osmium: 0,
} as const;

export interface BillingConfig {
  /** Monthly message caps for free and legacy plans. New paid plans are token-metered instead. */
  chatMessages: Record<Plan, number | null>;
  /** Monthly skill-call volume. `null` is unlimited; Taster is blocked by volume, never by domain. */
  skillCalls: Record<Plan, number | null>;
  /** Provider-reported total tokens per UTC month. `null` is unlimited. */
  aiTokens: Record<Plan, number | null>;
  /** Internal cost guard in USD, separate from the user-facing token allowance. */
  aiSpendUsd: Record<Plan, number | null>;
}

/**
 * Provisional caps. The numbers belong to the "Hominem — Paid Tier Plan" sheet; this module is the
 * only place they are expressed, and each can be overridden from the environment (see
 * billing.runtime.ts).
 */
export const DEFAULT_BILLING_CONFIG: BillingConfig = {
  chatMessages: {
    taster: 50,
    core: null,
    ai: null,
    founding_core: null,
    rhodium: null,
    iridium: null,
    osmium: null,
  },
  skillCalls: {
    taster: 500,
    core: null,
    ai: null,
    founding_core: null,
    rhodium: null,
    iridium: null,
    osmium: null,
  },
  aiTokens: {
    taster: 1_000_000,
    core: 3_900_000,
    ai: 8_500_000,
    founding_core: 3_900_000,
    rhodium: 8_500_000,
    iridium: 18_000_000,
    osmium: null,
  },
  aiSpendUsd: {
    taster: 10,
    core: 2.5,
    ai: 5.45,
    founding_core: 2.5,
    rhodium: 5.45,
    iridium: 11.4,
    osmium: null,
  },
};

/** A temporary local override cannot alter production or test plan limits. */
export function aiTokensForRuntime(
  nodeEnv: 'development' | 'production' | 'test',
  localTasterLimit?: number,
): BillingConfig['aiTokens'] {
  return nodeEnv === 'development' && localTasterLimit !== undefined
    ? { ...DEFAULT_BILLING_CONFIG.aiTokens, taster: localTasterLimit }
    : DEFAULT_BILLING_CONFIG.aiTokens;
}

export interface BillingLimits {
  chatMessagesPerMonth: number | null;
  skillCallsPerMonth: number | null;
  aiTokensPerMonth: number | null;
  aiSpendUsdPerMonth: number | null;
}

const PAID_STATUSES: readonly string[] = ['active', 'trialing'];

/** Whether the subscription is paid up right now: an active (or trialing) period that has not ended. */
function subscriptionGrantsAccess(
  subscription: Pick<BillingSubscriptionRecord, 'status' | 'currentPeriodEnd'>,
  now: Date,
): boolean {
  if (!PAID_STATUSES.includes(subscription.status)) return false;
  return new Date(subscription.currentPeriodEnd).getTime() > now.getTime();
}

/**
 * The plan the subscription grants now. A cancelled subscription keeps access until the paid period
 * ends; the moment Stripe marks it `canceled` (or the period lapses) the person is back on Taster.
 */
export function planFor(subscription: BillingSubscriptionRecord | null, now: Date): Plan {
  if (!subscription || !subscriptionGrantsAccess(subscription, now)) return 'taster';
  if (subscription.tier === 'rhodium' || subscription.tier === 'iridium') return subscription.tier;
  if (subscription.tier === 'ai') return 'ai';
  return subscription.founding ? 'founding_core' : 'core';
}

export function planForMembership(
  subscription: BillingSubscriptionRecord | null,
  hasOsmiumMembership: boolean,
  now: Date,
): Plan {
  return hasOsmiumMembership ? 'osmium' : planFor(subscription, now);
}

export function limitsFor(
  plan: Plan,
  config: BillingConfig = DEFAULT_BILLING_CONFIG,
): BillingLimits {
  return {
    chatMessagesPerMonth: config.chatMessages[plan],
    skillCallsPerMonth: config.skillCalls[plan],
    aiTokensPerMonth: config.aiTokens[plan],
    aiSpendUsdPerMonth: config.aiSpendUsd[plan],
  };
}

/** The monthly cap for one kind of interaction, or null when that plan does not cap it. */
export function limitFor(
  plan: Plan,
  kind: BillingUsageKind,
  config: BillingConfig = DEFAULT_BILLING_CONFIG,
): number | null {
  const limits = limitsFor(plan, config);
  return kind === 'chat' ? limits.chatMessagesPerMonth : limits.skillCallsPerMonth;
}

/** The stored subscription price, including legacy AI and Founding Core terms. */
export function pricePenceFor(tier: BillingTier, founding: boolean): number {
  if (tier === 'ai') return TIER_PRICES_PENCE.ai;
  if (tier === 'rhodium') return TIER_PRICES_PENCE.rhodium;
  if (tier === 'iridium') return TIER_PRICES_PENCE.iridium;
  return founding ? TIER_PRICES_PENCE.founding_core : TIER_PRICES_PENCE.core;
}

/** The UTC calendar month a usage count is measured over. */
export function usagePeriodStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}
