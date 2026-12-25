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
  });

  it('links Connected assistants to the connections route instead of a sheet', () => {
    const html = renderAccount();

    expect(html).toMatch(
      /<a[^>]*aria-label="Connected assistants[^"]*"[^>]*href="\/account\/connections"/,
    );
    expect(html).not.toMatch(/<button[^>]*aria-label="Connected assistants/);
  });
});
