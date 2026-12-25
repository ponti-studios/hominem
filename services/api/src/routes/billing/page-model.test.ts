import type { BillingMembershipRecord, BillingSubscriptionRecord } from '@hominem/db/billing';
import { describe, expect, it } from 'vitest';

import { DEFAULT_BILLING_CONFIG, limitsFor, type Plan } from '../../application/billing';
import type { BillingState } from '../../application/billing.service';
import { accountBillingModel } from './page-model';

function subscription(
  overrides: Partial<BillingSubscriptionRecord> = {},
): BillingSubscriptionRecord {
  return {
    userId: 'u1',
    tier: 'core',
    status: 'active',
    stripeCustomerId: 'cus_1',
    stripeSubscriptionId: 'sub_1',
    pricePence: 999,
    founding: false,
    currentPeriodEnd: '2027-01-14T00:00:00.000Z',
    cancelAtPeriodEnd: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function billingState(
  plan: Plan,
  activeSubscription: BillingSubscriptionRecord | null = null,
  membership: BillingMembershipRecord | null = null,
): BillingState {
  return {
    plan,
    subscription: activeSubscription,
    membership,
    limits: limitsFor(plan, DEFAULT_BILLING_CONFIG),
    usage: { chatMessages: 0, skillCalls: 0 },
    periodStart: '2026-12-01T00:00:00.000Z',
  };
}

describe('accountBillingModel', () => {
  it('keeps Titanium as the free current card and offers the paid tiers', () => {
    const model = accountBillingModel(billingState('taster'), 'Dana');

    expect(model.currentCard).toMatchObject({
      key: 'taster',
      name: 'Titanium',
      price: '£0',
      variant: 'titanium',
      seal: { number: '22', symbol: 'Ti' },
      current: true,
      action: { kind: 'note', text: 'Your current plan.' },
    });
    expect(model.currentCard.meta).toMatch(/^Up to 1M AI tokens, 50 messages/);
    expect(model.upgradeCards.map((card) => card.key)).toEqual(['core', 'rhodium', 'iridium']);
    expect(model.upgradeCards[0]).toMatchObject({
      key: 'core',
      variant: 'core',
      meta: '3.9M AI tokens each month.',
      action: { kind: 'checkout', tier: 'core', label: 'Subscribe' },
    });
    expect(model.note).toContain('Signed in as Dana.');
  });

  it('puts an active Core subscription on the current card with the Core surface', () => {
    const model = accountBillingModel(billingState('core', subscription()), 'Dana');

    expect(model.currentCard).toMatchObject({
      key: 'core',
      name: 'Core',
      variant: 'core',
      current: true,
      action: { kind: 'cancel', label: 'Cancel' },
    });
    expect(model.currentCard.meta).toContain('Renews 14 January 2027.');
    expect(model.currentCard.meta).toContain('3.9M AI tokens/month');
    expect(model.upgradeCards.map((card) => card.key)).toEqual(['rhodium', 'iridium']);
    expect(model.upgradeCards.every((card) => card.action.kind === 'change')).toBe(true);
  });

  it('keeps a cancelled subscription current through its paid period', () => {
    const model = accountBillingModel(
      billingState('core', subscription({ cancelAtPeriodEnd: true })),
      'Dana',
    );

    expect(model.currentCard).toMatchObject({
      key: 'core',
      variant: 'core',
      current: true,
      action: { kind: 'note', text: 'Your current plan.' },
    });
    expect(model.currentCard.meta).toContain('Cancelled — access ends 14 January 2027.');
    expect(model.upgradeCards.map((card) => card.key)).toEqual(['rhodium', 'iridium']);
  });

  it('gives Founding Core its shared Core surface and iron seal', () => {
    const model = accountBillingModel(
      billingState('founding_core', subscription({ founding: true, pricePence: 799 })),
      'Dana',
    );

    expect(model.currentCard).toMatchObject({
      key: 'founding_core',
      name: 'Founding Core',
      price: '£7.99',
      variant: 'core',
      seal: { number: '26', symbol: 'Fe' },
      current: true,
      action: { kind: 'cancel', label: 'Cancel' },
    });
    expect(model.currentCard.meta).toContain('founding price locked');
    expect(model.upgradeCards.map((card) => card.key)).toEqual(['rhodium', 'iridium']);
  });

  it('does not label another tier as founding price locked after a Founding Core switch', () => {
    const model = accountBillingModel(
      billingState('rhodium', subscription({ tier: 'rhodium', pricePence: 1999, founding: true })),
      'Dana',
    );

    expect(model.currentCard).toMatchObject({
      key: 'rhodium',
      name: 'Rhodium',
      price: '£19.99',
      variant: 'rhodium',
      seal: { number: '45', symbol: 'Rh' },
    });
    expect(model.currentCard.meta).not.toContain('founding price locked');
    expect(model.upgradeCards.map((card) => card.key)).toEqual(['core', 'iridium']);
  });

  it('treats legacy AI as Rhodium-equivalent and hides the duplicate Rhodium switch', () => {
    const model = accountBillingModel(
      billingState('ai', subscription({ tier: 'ai', pricePence: 1999 })),
      'Dana',
    );

    expect(model.currentCard).toMatchObject({
      key: 'ai',
      name: 'AI',
      price: '£19.99',
      variant: 'core',
      current: true,
      action: { kind: 'cancel', label: 'Cancel' },
    });
    expect(model.currentCard.meta).toContain('8.5M AI tokens/month');
    expect(model.currentCard.meta).not.toContain('founding price locked');
    expect(model.upgradeCards.map((card) => card.key)).toEqual(['core', 'iridium']);
  });

  it('uses the metallic surface and seal for active Rhodium and Iridium plans', () => {
    const rhodium = accountBillingModel(
      billingState('rhodium', subscription({ tier: 'rhodium', pricePence: 1999 })),
      'Dana',
    );
    expect(rhodium.currentCard).toMatchObject({
      key: 'rhodium',
      variant: 'rhodium',
      seal: { number: '45', symbol: 'Rh' },
      current: true,
      action: { kind: 'cancel', label: 'Cancel' },
    });
    expect(rhodium.upgradeCards.map((card) => card.key)).toEqual(['core', 'iridium']);

    const iridium = accountBillingModel(
      billingState('iridium', subscription({ tier: 'iridium', pricePence: 3999 })),
      'Dana',
    );
    expect(iridium.currentCard).toMatchObject({
      key: 'iridium',
      variant: 'iridium',
      seal: { number: '77', symbol: 'Ir' },
      current: true,
      action: { kind: 'cancel', label: 'Cancel' },
    });
    expect(iridium.upgradeCards.map((card) => card.key)).toEqual(['core', 'rhodium']);
  });

  it('keeps Osmium as the sole current plan and offers no upgrades', () => {
    const model = accountBillingModel(
      billingState('osmium', null, {
        userId: 'u1',
        tier: 'osmium',
        grantedByUserId: 'admin-1',
        grantedAt: '2026-10-26T00:00:00.000Z',
      }),
      'Dana',
    );

    expect(model.currentCard).toMatchObject({
      key: 'osmium',
      name: 'Osmium Membership',
      variant: 'osmium',
      seal: { number: '76', symbol: 'Os' },
      tag: 'Your membership',
      current: true,
      action: { kind: 'note' },
    });
    expect(model.upgradeCards).toEqual([]);
    expect(model.note).toContain('Your Osmium membership is complimentary and unlimited.');
  });
});
