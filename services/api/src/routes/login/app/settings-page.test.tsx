// @jsxImportSource react
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { AccountBillingCard } from './init';
import { SettingsPage } from './settings-page';

function renderAccount(currentPlan: AccountBillingCard | null = null, unlimitedPlan = false) {
  const queryClient = new QueryClient();
  return renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <SettingsPage
        creditPence={null}
        creditUrl={null}
        currentPlan={currentPlan}
        unlimitedPlan={unlimitedPlan}
        embedded={false}
        loginNextUrl="/account"
        section="account"
        user={{ id: 'u1', name: 'Ada Lovelace', email: 'ada@example.com' }}
      />
    </QueryClientProvider>,
  );
}

const tasterPlan: AccountBillingCard = {
  key: 'taster',
  name: 'Titanium',
  price: '£0',
  meta: 'Up to 1M AI tokens, 50 messages and 500 MCP tool calls a month.',
  current: true,
  variant: 'titanium',
  seal: { number: '22', symbol: 'Ti' },
  action: { kind: 'note', text: 'Your current plan.' },
};

const corePlan: AccountBillingCard = {
  key: 'core',
  name: 'Core',
  price: '£9.99',
  period: '/mo',
  meta: 'Renews 14 January 2027. £9.99 per month · 3.9M AI tokens/month · 500 MCP calls/month.',
  current: true,
  variant: 'core',
  action: { kind: 'cancel', label: 'Cancel' },
};

const osmiumPlan: AccountBillingCard = {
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

describe('SettingsPage profile', () => {
  it('renders Name and Email rows above AI usage in the account list', () => {
    const html = renderAccount();

    expect(html).toContain('aria-label="Name"');
    expect(html).toContain('value="Ada Lovelace"');
    expect(html).toMatch(/<div[^>]*aria-label="Email: ada@example.com"/);
    expect(html.indexOf('>Name<')).toBeLessThan(html.indexOf('>Email<'));
    expect(html.indexOf('>Email<')).toBeLessThan(html.indexOf('>AI usage<'));
    expect(html).not.toContain('aria-label="Profile"');
    expect(html).not.toContain('<dialog');
  });

  it('keeps the remaining account rows available', () => {
    const html = renderAccount();

    expect(html).toContain('AI usage');
    expect(html).toContain('Connected assistants');
    expect(html).toContain('Your data');
    expect(html).not.toContain('AI usage ·');
    expect(html).toMatch(/<a[^>]*aria-label="Plans"[^>]*href="\/account\/upgrade"/);
    expect(html).toContain('>Plans</a>');
    expect(html).not.toContain('>Billing<');
    expect(html).toMatch(/<a[^>]*aria-label="Your data"[^>]*href="\/account\/data"/);
    expect(html).not.toMatch(/<button[^>]*aria-label="Your data"/);
  });

  it('links Connected assistants to the connections route instead of a sheet', () => {
    const html = renderAccount();

    expect(html).toMatch(
      /<a[^>]*aria-label="Connected assistants[^"]*"[^>]*href="\/account\/connections"/,
    );
    expect(html).not.toMatch(/<button[^>]*aria-label="Connected assistants/);
  });

  it('uses the Omiro logo without the account header meta label', () => {
    const html = renderAccount();

    expect(html).toMatch(/<a[^>]*aria-label="Omiro"[^>]*href="\/account"/);
    expect(html).toMatch(/<img[^>]*src="[^"]*omiro-logo[^"]*"/);
    expect(html).not.toMatch(/<span[^>]*>Account<\/span>/);
  });
});

describe('SettingsPage permissions', () => {
  it('renders connected-app permissions as readable groups instead of JSON', () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(['oauth-clients'], {
      clients: [
        {
          clientId: 'muse',
          name: 'Muse',
          uri: null,
          icon: null,
          scopes: [
            'offline_access',
            'openid',
            'career:read',
            'career:write',
            'finance:read',
            'finance:read',
          ],
          authorizedAt: '2026-12-17T00:00:00.000Z',
        },
      ],
    });
    const html = renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <SettingsPage
          creditPence={null}
          creditUrl={null}
          currentPlan={null}
          unlimitedPlan={false}
          embedded={false}
          loginNextUrl="/account/connections"
          section="connections"
          user={{ id: 'u1', name: 'Ada Lovelace', email: 'ada@example.com' }}
        />
      </QueryClientProvider>,
    );

    expect(html).not.toContain('id="settings-title"');
    expect(html).not.toContain('Connected apps and tokens');
    expect(html).toContain('aria-labelledby="connected-apps-title"');
    expect(html).toContain('aria-labelledby="personal-tokens-title"');
    expect(html).toContain('>Connected apps</h2>');
    expect(html).toContain('>Personal tokens</h2>');
    expect(html).toContain('>Offline access<');
    expect(html).toContain('>Career<');
    expect(html).toContain('>Finance<');
    expect(html).toContain('aria-label="Read"');
    expect(html).toContain('aria-label="Write"');
    expect(html).not.toContain('>read<');
    expect(html).not.toContain('>write<');
    expect(html).not.toContain('career:read');
    expect(html).not.toContain('["');
  });
});

describe('SettingsPage current plan', () => {
  it('renders the Titanium card on the account home with an upgrade link', () => {
    const html = renderAccount(tasterPlan);

    expect(html).toContain('aria-label="Titanium plan"');
    expect(html).toContain('>Titanium</h2>');
    expect(html).toContain('<small>22</small>');
    expect(html).toContain('<strong>Ti</strong>');
    expect(html).toContain('Your current plan.');
    expect(html).toContain('href="/account/upgrade">Upgrade</a>');
    expect(html).not.toContain('action="/billing/checkout"');
    expect(html).not.toContain('>Subscribe</button>');
  });

  it('keeps the cancel action and change-plan link on a paid current plan card', () => {
    const html = renderAccount(corePlan);

    expect(html).toContain('aria-label="Core plan"');
    expect(html).toContain('Renews 14 January 2027.');
    expect(html).toContain('action="/billing/cancel"');
    expect(html).toContain('>Cancel</button>');
    expect(html).toContain('href="/account/upgrade">Change plan</a>');
    expect(html.indexOf('>Change plan</a>')).toBeLessThan(html.indexOf('>Cancel</button>'));
  });

  it('renders the Osmium membership without upgrade, cancel, or Plans navigation', () => {
    const html = renderAccount(osmiumPlan, true);

    expect(html).toContain('aria-label="Osmium Membership plan"');
    expect(html).toContain('Complimentary');
    expect(html).toContain('Your membership');
    expect(html).toContain('A rare tier.');
    expect(html).not.toContain('action="/billing/cancel"');
    expect(html).not.toContain('>Upgrade</a>');
    expect(html).not.toContain('>Change plan</a>');
    expect(html).not.toContain('>Plans</a>');
    expect(html).not.toContain('aria-label="Plans"');
    expect(html).toContain('>Account</a>');
    expect(html).toContain('>Usage</a>');
  });
});
