import { createHmac, randomUUID } from 'node:crypto';

import type {
  BillingMembershipRecord,
  BillingSubscriptionRecord,
  BillingUsageKind,
  SaveBillingSubscriptionInput,
} from '@hominem/db/billing';
import { Hono } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

const mocks = vi.hoisted(() => {
  const state: {
    subscription: BillingSubscriptionRecord | null;
    membership: BillingMembershipRecord | null;
  } = { subscription: null, membership: null };
  const aiUsage = {
    totalCostUsd: 4,
    limitUsd: 10,
    remainingUsd: 6,
    isOverLimit: false,
    totalTokens: 400_000,
    periodStart: '2026-10-01T00:00:00.000Z',
    periodEnd: '2026-11-01T00:00:00.000Z',
  };
  const usage: Array<{ userId: string; kind: BillingUsageKind }> = [];
  const stripe = {
    createSubscriptionCheckout: vi.fn(),
    subscription: vi.fn(),
    updateSubscriptionPlan: vi.fn(),
    cancelSubscriptionAtPeriodEnd: vi.fn(),
    cancelSubscriptionNow: vi.fn(),
  };
  const store = {
    get: async () => state.subscription,
    getOsmiumMembership: async () => state.membership,
    grantOsmiumMembership: async (input: { userId: string; grantedByUserId: string }) => {
      state.membership = {
        ...input,
        tier: 'osmium',
        grantedAt: '2026-10-26T00:00:00.000Z',
      };
      return state.membership;
    },
    revokeOsmiumMembership: async () => false,
    save: async (input: SaveBillingSubscriptionInput) => {
      const record: BillingSubscriptionRecord = {
        userId: input.userId,
        tier: input.tier,
        status: input.status,
        stripeCustomerId: input.stripeCustomerId,
        stripeSubscriptionId: input.stripeSubscriptionId,
        pricePence: input.pricePence,
        founding: input.founding,
        currentPeriodEnd: input.currentPeriodEnd.toISOString(),
        cancelAtPeriodEnd: input.cancelAtPeriodEnd,
        createdAt: '2026-10-26T00:00:00.000Z',
        updatedAt: '2026-10-26T00:00:00.000Z',
      };
      state.subscription = record;
      return record;
    },
    recordUsageWithinLimit: async (input: {
      userId: string;
      kind: BillingUsageKind;
      limit: number;
    }) => {
      const used = usage.filter(
        (event) => event.userId === input.userId && event.kind === input.kind,
      ).length;
      if (used >= input.limit) return false;
      usage.push({ userId: input.userId, kind: input.kind });
      return true;
    },
    recordUsage: async (input: { userId: string; kind: BillingUsageKind }) => {
      usage.push(input);
    },
    usageCount: async (input: { userId: string; kind: BillingUsageKind }) =>
      usage.filter((event) => event.userId === input.userId && event.kind === input.kind).length,
  };
  const config = {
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
      ai: 3_000_000,
      founding_core: 3_900_000,
      rhodium: 8_500_000,
      iridium: 18_000_000,
      osmium: null,
    },
    aiSpendUsd: {
      taster: 10,
      core: 2.5,
      ai: 10,
      founding_core: 2.5,
      rhodium: 5.45,
      iridium: 11.4,
      osmium: null,
    },
  };
  return { state, aiUsage, usage, stripe, store, config };
});

// Generated per run: the webhook code only needs a shared opaque value to sign with.
const SIGNING_KEY = randomUUID();

vi.mock('../../env', () => ({
  env: {
    API_URL: 'https://api.test',
  },
}));

vi.mock('../../application/billing.runtime', () => ({
  billingWebhookSecret: () => SIGNING_KEY,
  billingRules: () => ({ store: mocks.store, config: mocks.config }),
  billingDeps: () => ({ store: mocks.store, stripe: mocks.stripe, config: mocks.config }),
}));

vi.mock('../../application/ai-usage.service', () => ({
  getMonthlyUsageStatus: async () => mocks.aiUsage,
}));

import { billingRoutes } from './index';

const USER = { id: 'u1', email: 'a@b.co', name: 'Dana' };

function app(authenticated = true) {
  const shell = new Hono<{ Variables: { auth?: unknown } }>();
  if (authenticated) {
    shell.use('*', async (c, next) => {
      c.set('auth', {
        userId: USER.id,
        user: { ...USER, emailVerified: true, createdAt: '', updatedAt: '', image: null },
        credential: 'session',
        scopes: [],
      });
      await next();
    });
  }
  return shell.route('/', billingRoutes);
}

function subscription(
  overrides: Partial<BillingSubscriptionRecord> = {},
): BillingSubscriptionRecord {
  return {
    userId: USER.id,
    tier: 'core',
    status: 'active',
    stripeCustomerId: 'cus_1',
    stripeSubscriptionId: 'sub_1',
    pricePence: 999,
    founding: false,
    currentPeriodEnd: '2099-11-26T00:00:00.000Z',
    cancelAtPeriodEnd: false,
    createdAt: '2026-10-26T00:00:00.000Z',
    updatedAt: '2026-10-26T00:00:00.000Z',
    ...overrides,
  };
}

function form(body: Record<string, string>) {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body).toString(),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.state.subscription = null;
  mocks.state.membership = null;
  Object.assign(mocks.aiUsage, {
    totalCostUsd: 4,
    limitUsd: 10,
    remainingUsd: 6,
    isOverLimit: false,
  });
  mocks.usage.length = 0;
  mocks.stripe.createSubscriptionCheckout.mockResolvedValue({
    id: 'cs_1',
    url: 'https://checkout.stripe.test/cs_1',
  });
  mocks.stripe.updateSubscriptionPlan.mockResolvedValue(undefined);
  mocks.stripe.cancelSubscriptionAtPeriodEnd.mockResolvedValue(undefined);
});

const accountBillingInitSchema = z.object({
  title: z.string(),
  note: z.string(),
  cards: z.array(
    z.object({
      key: z.string(),
      name: z.string(),
      price: z.string(),
      period: z.string().optional(),
      meta: z.string(),
      current: z.boolean(),
      tag: z.string().optional(),
      variant: z.string().optional(),
      seal: z.object({ number: z.string(), symbol: z.string() }).optional(),
      action: z.object({
        kind: z.string(),
        tier: z.string().optional(),
        label: z.string().optional(),
        text: z.string().optional(),
      }),
    }),
  ),
});

function readInit(page: string) {
  const match = page.match(/window\.__AUTH_INIT__=([\s\S]*?);<\/script>/);
  if (!match?.[1]) throw new Error('Missing auth init');
  return accountBillingInitSchema.parse(JSON.parse(match[1]));
}

describe('GET /account/upgrade', () => {
  it('redirects the former billing URL to the upgrade route', async () => {
    const response = await app().request('/billing?from=old-link');
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/account/upgrade?from=old-link');
  });

  it('redirects the account billing route to the upgrade route', async () => {
    const response = await app().request('/account/billing?from=old-link');
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/account/upgrade?from=old-link');
  });

  it('sends a signed-out visitor through hosted login and back', async () => {
    const response = await app(false).request('/account/upgrade');
    expect(response.status).toBe(303);
    const location = response.headers.get('location') ?? '';
    expect(location).toContain('/login');
    expect(decodeURIComponent(location)).toContain('/account/upgrade');
  });

  it('offers the other paid plans and checkout actions on the free tier', async () => {
    const response = await app().request('/account/upgrade');
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const page = await response.text();
    expect(page).toContain('/src/routes/login/app/entries/account-billing.tsx');
    expect(page).not.toContain('billing-page');
    expect(page).not.toContain('Usage this month');
    const init = readInit(page);
    expect(page).toContain('<title>Upgrade | Hominem</title>');
    expect(init.title).toBe('Upgrade your plan');
    expect(init.cards.map((card) => card.name)).toEqual(['Core', 'Rhodium', 'Iridium']);
    expect(init.cards[0]).toMatchObject({
      key: 'core',
      price: '£9.99',
      period: '/mo',
      current: false,
      variant: 'core',
      meta: '3.9M AI tokens each month.',
      action: { kind: 'checkout', tier: 'core', label: 'Subscribe' },
    });
    expect(init.cards[1]).toMatchObject({
      key: 'rhodium',
      price: '£19.99',
      variant: 'rhodium',
      seal: { number: '45', symbol: 'Rh' },
      action: { kind: 'checkout', tier: 'rhodium', label: 'Subscribe' },
    });
    expect(init.cards[2]).toMatchObject({
      key: 'iridium',
      price: '£39.99',
      variant: 'iridium',
      seal: { number: '77', symbol: 'Ir' },
      action: { kind: 'checkout', tier: 'iridium', label: 'Subscribe' },
    });
    expect(init.note).toContain('Payments and receipts are handled by Stripe.');
    expect(init.note).toContain('Signed in as Dana.');
  });

  it('redirects Osmium members to the account page with no other plans to offer', async () => {
    mocks.state.membership = {
      userId: USER.id,
      tier: 'osmium',
      grantedByUserId: 'admin-1',
      grantedAt: '2026-10-26T00:00:00.000Z',
    };
    const response = await app().request('/account/upgrade');

    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/account');
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('omits the current paid plan and offers the other plans with switch actions', async () => {
    mocks.state.subscription = subscription({ cancelAtPeriodEnd: true });
    const page = await (await app().request('/account/upgrade')).text();
    const init = readInit(page);
    expect(page).toContain('<title>Change plan | Hominem</title>');
    expect(init.title).toBe('Change your plan');
    expect(init.cards.map((card) => card.key)).toEqual(['rhodium', 'iridium']);
    expect(init.cards.every((card) => card.action.kind === 'change')).toBe(true);
    expect(init.cards[0]?.action).toMatchObject({
      kind: 'change',
      tier: 'rhodium',
      label: 'Switch to Rhodium',
    });
    expect(init.cards.some((card) => card.action.label === 'Cancel')).toBe(false);
    expect(page).not.toContain('Cancelled — access ends');
  });

  it('omits Founding Core from the upgrade choices', async () => {
    mocks.state.subscription = subscription({ pricePence: 799, founding: true });
    const page = await (await app().request('/account/upgrade')).text();
    const init = readInit(page);
    expect(init.cards.map((card) => card.key)).toEqual(['rhodium', 'iridium']);
  });

  it('offers Core and Iridium, not the equivalent Rhodium, to legacy AI subscribers', async () => {
    mocks.state.subscription = subscription({ tier: 'ai', pricePence: 1999 });
    const page = await (await app().request('/account/upgrade')).text();
    const init = readInit(page);
    expect(init.title).toBe('Change your plan');
    expect(init.cards.map((card) => card.key)).toEqual(['core', 'iridium']);
  });

  it('offers the other plans when Rhodium or Iridium is already active', async () => {
    mocks.state.subscription = subscription({ tier: 'rhodium', pricePence: 1999 });
    let init = readInit(await (await app().request('/account/upgrade')).text());
    expect(init.cards.map((card) => card.key)).toEqual(['core', 'iridium']);
    expect(init.cards.find((card) => card.key === 'core')?.action).toMatchObject({
      kind: 'change',
      label: 'Switch to Core',
    });

    mocks.state.subscription = subscription({ tier: 'iridium', pricePence: 3999 });
    init = readInit(await (await app().request('/account/upgrade')).text());
    expect(init.cards.map((card) => card.key)).toEqual(['core', 'rhodium']);
  });
});

describe('GET /account/usage', () => {
  it('returns a signed-out visitor to usage after hosted login', async () => {
    const response = await app(false).request('/account/usage');
    expect(response.status).toBe(303);
    expect(decodeURIComponent(response.headers.get('location') ?? '')).toContain('/account/usage');
  });

  it('renders the account usage page with the account shell and AI-first summary data', async () => {
    const response = await app().request('/account/usage');
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const page = await response.text();
    expect(page).toContain('/src/routes/login/app/entries/account-usage.tsx');
    expect(page).toContain('"aiUsedPercent":40');
    expect(page).toContain('"aiRemainingPercent":60');
    expect(page).toContain('"mcpUsed":0');
    expect(page).toContain('"mcpLimit":500');
    expect(page).toContain('"unlimitedPlan":false');
    expect(page).not.toContain('billing-page__usage');
    expect(page).not.toContain('Messages');
    expect(page).not.toContain('AI spend');
    expect(page).not.toContain('$4.00');
    expect(page).not.toContain('View AI usage details');
  });

  it('passes unlimited AI allowance without a progress cap for Osmium', async () => {
    mocks.state.membership = {
      userId: USER.id,
      tier: 'osmium',
      grantedByUserId: 'admin-1',
      grantedAt: '2026-10-26T00:00:00.000Z',
    };
    const page = await (await app().request('/account/usage')).text();

    expect(page).toContain('/src/routes/login/app/entries/account-usage.tsx');
    expect(page).toContain('"aiUsedPercent":null');
    expect(page).toContain('"aiRemainingPercent":null');
    expect(page).toContain('"mcpLimit":null');
    expect(page).toContain('"unlimitedPlan":true');
    expect(page).not.toContain('$4.00');
  });
});

describe('POST /billing/checkout', () => {
  it('has no pre-checkout country step: the plan card posts straight to checkout', async () => {
    const response = await app().request('/billing/checkout?tier=core');
    expect(response.status).toBe(404);
    expect(mocks.stripe.createSubscriptionCheckout).not.toHaveBeenCalled();
  });

  it('refuses checkout for Osmium members', async () => {
    mocks.state.membership = {
      userId: USER.id,
      tier: 'osmium',
      grantedByUserId: 'admin-1',
      grantedAt: '2026-10-26T00:00:00.000Z',
    };
    const response = await app().request('/billing/checkout', form({ tier: 'core' }));
    expect(response.status).toBe(403);
    expect(mocks.stripe.createSubscriptionCheckout).not.toHaveBeenCalled();
  });

  it('starts a Core subscription at £9.99 when the founding seats are gone', async () => {
    const response = await app().request('/billing/checkout', form({ tier: 'core' }));
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('https://checkout.stripe.test/cs_1');
    expect(mocks.stripe.createSubscriptionCheckout).toHaveBeenCalledWith(
      expect.objectContaining({ tier: 'core', pricePence: 999, founding: false }),
    );
  });

  it('does not issue new Founding Core prices', async () => {
    await app().request('/billing/checkout', form({ tier: 'core' }));
    expect(mocks.stripe.createSubscriptionCheckout).toHaveBeenCalledWith(
      expect.objectContaining({ pricePence: 999, founding: false }),
    );
  });

  it('refuses a second subscription for someone already paying', async () => {
    mocks.state.subscription = subscription();
    const response = await app().request('/billing/checkout', form({ tier: 'core' }));
    expect(response.status).toBe(409);
    expect(mocks.stripe.createSubscriptionCheckout).not.toHaveBeenCalled();
  });

  it('rejects an unknown tier without calling Stripe', async () => {
    const response = await app().request('/billing/checkout', form({ tier: 'platinum' }));
    expect(response.status).toBe(400);
    expect(mocks.stripe.createSubscriptionCheckout).not.toHaveBeenCalled();
  });

  it('rejects AI as a new subscription', async () => {
    const response = await app().request('/billing/checkout', form({ tier: 'ai' }));
    expect(response.status).toBe(400);
    expect(mocks.stripe.createSubscriptionCheckout).not.toHaveBeenCalled();
  });
});

describe('POST /billing/change and /billing/cancel', () => {
  it('downgrades AI to Core', async () => {
    mocks.state.subscription = subscription({ tier: 'ai', pricePence: 1999 });
    const response = await app().request('/billing/change', form({ tier: 'core' }));
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/account');
    expect(mocks.stripe.updateSubscriptionPlan).toHaveBeenCalledWith('sub_1', 999, 'core', false);
    expect(mocks.state.subscription?.tier).toBe('core');
  });

  it('renders the branded recovery page when Stripe cannot change a plan', async () => {
    mocks.state.subscription = subscription({ tier: 'ai', pricePence: 1999 });
    mocks.stripe.updateSubscriptionPlan.mockRejectedValueOnce(new Error('Stripe unavailable'));

    const response = await app().request('/billing/change', form({ tier: 'core' }));
    const page = await response.text();

    expect(response.status).toBe(400);
    expect(page).toContain('class="billing-error"');
    expect(page).toContain('Could not change the plan.');
    expect(page).toContain('The plan change didn’t complete.');
    expect(page).toContain('href="/account/upgrade"');
  });

  it('cancels at the end of the period', async () => {
    mocks.state.subscription = subscription();
    const response = await app().request('/billing/cancel', form({}));
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/account');
    expect(mocks.stripe.cancelSubscriptionAtPeriodEnd).toHaveBeenCalledWith('sub_1');
    expect(mocks.state.subscription?.cancelAtPeriodEnd).toBe(true);
  });

  it('refuses to change or cancel when there is no paid subscription', async () => {
    expect((await app().request('/billing/change', form({ tier: 'core' }))).status).toBe(400);
    expect((await app().request('/billing/cancel', form({}))).status).toBe(400);
  });
});

describe('GET /billing/done', () => {
  it('renders the Labs-style checkout confirmation without claiming the webhook has finished', async () => {
    const response = await app().request('/billing/done');
    const page = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(page).toContain('Checkout complete');
    expect(page).toContain("font-family: 'JetBrains Mono'");
    expect(page).toContain('Your Hominem account is updating now');
    expect(page).not.toContain('Your new plan is active now');
    expect(page).toContain('href="/account"');
  });
});

describe('POST /webhooks/stripe/billing', () => {
  function signed(body: string, secret = SIGNING_KEY) {
    const t = Math.floor(Date.now() / 1000);
    const v1 = createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
    return { 'stripe-signature': `t=${t},v1=${v1}` };
  }

  const event = JSON.stringify({
    type: 'customer.subscription.created',
    data: { object: { id: 'sub_1' } },
  });

  it('rejects a bad signature and writes nothing', async () => {
    const response = await app(false).request('/webhooks/stripe/billing', {
      method: 'POST',
      headers: signed(event, randomUUID()),
      body: event,
    });
    expect(response.status).toBe(400);
    expect(mocks.stripe.subscription).not.toHaveBeenCalled();
  });

  it('applies a verified subscription event', async () => {
    mocks.stripe.subscription.mockResolvedValue({
      stripeSubscriptionId: 'sub_1',
      stripeCustomerId: 'cus_1',
      status: 'active',
      pricePence: 999,
      currentPeriodEnd: new Date('2099-11-26T00:00:00.000Z'),
      cancelAtPeriodEnd: false,
      userId: USER.id,
      tier: 'core',
      founding: false,
    });
    const response = await app(false).request('/webhooks/stripe/billing', {
      method: 'POST',
      headers: signed(event),
      body: event,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true });
    expect(mocks.state.subscription?.tier).toBe('core');
  });

  it('accepts a retried subscription event without duplicating its billing state', async () => {
    mocks.stripe.subscription.mockResolvedValue({
      stripeSubscriptionId: 'sub_1',
      stripeCustomerId: 'cus_1',
      status: 'active',
      pricePence: 999,
      currentPeriodEnd: new Date('2099-11-26T00:00:00.000Z'),
      cancelAtPeriodEnd: false,
      userId: USER.id,
      tier: 'core',
      founding: false,
    });

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await app(false).request('/webhooks/stripe/billing', {
        method: 'POST',
        headers: signed(event),
        body: event,
      });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ received: true });
    }

    expect(mocks.stripe.subscription).toHaveBeenCalledTimes(2);
    expect(mocks.state.subscription).toMatchObject({
      stripeSubscriptionId: 'sub_1',
      tier: 'core',
      status: 'active',
    });
  });

  it('accepts an event it does not act on', async () => {
    const other = JSON.stringify({ type: 'invoice.paid', data: { object: { id: 'in_1' } } });
    const response = await app(false).request('/webhooks/stripe/billing', {
      method: 'POST',
      headers: signed(other),
      body: other,
    });
    expect(response.status).toBe(200);
    expect(mocks.stripe.subscription).not.toHaveBeenCalled();
  });
});
