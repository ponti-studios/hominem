/** View data for the current-plan card and the upgrade route. */
import { TIER_PRICES_PENCE, type Plan } from '../../application/billing';
import type { BillingState } from '../../application/billing.service';

type AccountBillingCardModel = {
  key: string;
  name: string;
  price: string;
  period?: string;
  meta: string;
  current: boolean;
  tag?: string;
  variant?: 'osmium' | 'titanium' | 'core' | 'rhodium' | 'iridium';
  seal?: { number: string; symbol: string };
  action:
    | {
        kind: 'checkout' | 'change';
        tier: 'core' | 'rhodium' | 'iridium';
        label: string;
        secondary?: boolean;
      }
    | { kind: 'cancel'; label: string }
    | { kind: 'note'; text: string };
};

type AccountBillingPageModel = {
  currentCard: AccountBillingCardModel;
  upgradeCards: AccountBillingCardModel[];
  note: string;
};

const DATE_FORMATTER = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long' });

const PLAN_NAMES: Record<Plan, string> = {
  taster: 'Titanium',
  core: 'Core',
  ai: 'AI',
  founding_core: 'Founding Core',
  rhodium: 'Rhodium',
  iridium: 'Iridium',
  osmium: 'Osmium',
};

function pounds(pence: number): string {
  return `£${(pence / 100).toFixed(2)}`;
}

function formatTokens(tokens: number): string {
  return tokens >= 1_000_000 ? `${tokens / 1_000_000}M` : tokens.toLocaleString('en-GB');
}

function dateLabel(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return DATE_FORMATTER.format(date);
}

export function accountBillingModel(state: BillingState, name: string): AccountBillingPageModel {
  const plan = state.plan;
  const osmium = plan === 'osmium';
  const paid = plan !== 'taster' && !osmium;
  const subscription = state.subscription;
  const upgradeCards: AccountBillingCardModel[] = [];
  const publicTokenBudgets = { core: 3_900_000, rhodium: 8_500_000, iridium: 18_000_000 } as const;

  let currentCard: AccountBillingCardModel;
  if (osmium) {
    currentCard = {
      key: 'osmium',
      name: 'Osmium Membership',
      price: 'Complimentary',
      meta: 'Unlimited messages, MCP tools and AI usage. No recurring charge.',
      current: true,
      variant: 'osmium',
      seal: { number: '76', symbol: 'Os' },
      tag: 'Your membership',
      action: {
        kind: 'note',
        text: 'A rare tier. Yours for as long as it’s assigned to your account.',
      },
    };
  } else if (!paid) {
    currentCard = {
      key: 'taster',
      name: 'Titanium',
      price: '£0',
      meta: `Up to ${state.limits.aiTokensPerMonth ? formatTokens(state.limits.aiTokensPerMonth) : 'unlimited'} AI tokens, ${state.limits.chatMessagesPerMonth?.toLocaleString('en-GB') ?? 'unlimited'} messages and ${state.limits.skillCallsPerMonth?.toLocaleString('en-GB') ?? 'unlimited'} MCP tool calls a month.`,
      current: plan === 'taster',
      variant: 'titanium',
      seal: { number: '22', symbol: 'Ti' },
      action: { kind: 'note', text: 'Your current plan.' },
    };
  } else {
    const renews = dateLabel(subscription?.currentPeriodEnd);
    const pricePence = subscription?.pricePence ?? TIER_PRICES_PENCE.core;
    const aiAllowance =
      state.limits.aiTokensPerMonth === null
        ? 'unlimited AI usage'
        : `${formatTokens(state.limits.aiTokensPerMonth)} AI tokens/month`;
    const mcpAllowance =
      state.limits.skillCallsPerMonth === null
        ? 'unlimited MCP calls'
        : `${state.limits.skillCallsPerMonth.toLocaleString('en-GB')} MCP calls/month`;
    const variant: 'core' | 'rhodium' | 'iridium' =
      plan === 'rhodium' ? 'rhodium' : plan === 'iridium' ? 'iridium' : 'core';
    const seal =
      plan === 'founding_core'
        ? { number: '26', symbol: 'Fe' }
        : plan === 'rhodium'
          ? { number: '45', symbol: 'Rh' }
          : plan === 'iridium'
            ? { number: '77', symbol: 'Ir' }
            : undefined;
    currentCard = {
      key: plan,
      name: PLAN_NAMES[plan],
      price: pounds(pricePence),
      period: '/mo',
      meta: subscription?.cancelAtPeriodEnd
        ? `Cancelled — access ends ${renews}. ${pounds(pricePence)} per month · ${aiAllowance} · ${mcpAllowance}.`
        : `Renews ${renews}. ${pounds(pricePence)} per month${plan === 'founding_core' ? ' · founding price locked' : ''} · ${aiAllowance} · ${mcpAllowance}.`,
      current: true,
      variant,
      ...(seal ? { seal } : {}),
      action: subscription?.cancelAtPeriodEnd
        ? { kind: 'note', text: 'Your current plan.' }
        : { kind: 'cancel', label: 'Cancel' },
    };
  }

  if (!osmium) {
    for (const tier of ['core', 'rhodium', 'iridium'] as const) {
      // Legacy AI matches Rhodium's price and allowance, so switching to Rhodium is not an offer.
      const current =
        plan === tier ||
        (tier === 'core' && plan === 'founding_core') ||
        (tier === 'rhodium' && plan === 'ai');
      if (current) continue;
      const pricePence = TIER_PRICES_PENCE[tier];
      const budget = publicTokenBudgets[tier];
      const tierName = tier[0]!.toUpperCase() + tier.slice(1);
      upgradeCards.push({
        key: tier,
        name: tierName,
        price: pounds(pricePence),
        period: '/mo',
        meta: `${formatTokens(budget)} AI tokens each month.`,
        current: false,
        variant: tier === 'core' ? 'core' : tier,
        ...(tier === 'rhodium'
          ? { seal: { number: '45', symbol: 'Rh' } }
          : tier === 'iridium'
            ? { seal: { number: '77', symbol: 'Ir' } }
            : {}),
        action: paid
          ? {
              kind: 'change',
              tier,
              label: `Switch to ${tierName}`,
              secondary: true,
            }
          : { kind: 'checkout', tier, label: 'Subscribe' },
      });
    }
  }

  const note = `${osmium ? 'Your Osmium membership is complimentary and unlimited.' : 'Payments and receipts are handled by Stripe. Prices are in pounds and renew monthly until you cancel.'}${name ? ` Signed in as ${name}.` : ''}`;
  return { currentCard, upgradeCards, note };
}
