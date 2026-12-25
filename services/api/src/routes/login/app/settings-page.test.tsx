// @jsxImportSource react
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { SettingsPage } from './settings-page';

function renderAccount() {
  const queryClient = new QueryClient();
  return renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <SettingsPage
        creditPence={null}
        creditUrl={null}
        embedded={false}
        loginNextUrl="/account"
        section="account"
        user={{ id: 'u1', name: 'Ada Lovelace', email: 'ada@example.com' }}
      />
    </QueryClientProvider>,
  );
}

describe('SettingsPage profile', () => {
  it('renders the profile form directly on the account page', () => {
    const html = renderAccount();

    expect(html).toContain('aria-label="Profile"');
    expect(html).toContain('aria-label="Name"');
    expect(html).toContain('value="Ada Lovelace"');
    expect(html).toContain('ada@example.com');
    expect(html).not.toContain('aria-label="Profile: Ada Lovelace"');
    expect(html).not.toContain('<dialog');
  });

  it('keeps the remaining account rows available', () => {
    const html = renderAccount();

    expect(html).toContain('AI usage');
    expect(html).toContain('Connected assistants');
    expect(html).toContain('Your data');
    expect(html).not.toContain('AI usage ·');
    expect(html).toMatch(/<a[^>]*aria-label="Billing"[^>]*href="\/account\/billing"/);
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
