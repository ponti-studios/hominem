import { Hono } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  handler: vi.fn<(request: Request) => Promise<Response>>(),
  billingState: vi.fn(),
}));

vi.mock('../auth/trusted-origins', () => ({
  getTrustedOrigins: () => [
    'http://localhost:4040',
    'https://career.ponti.io',
    'https://finance.ponti.io',
    'https://labs.ponti.io',
    'https://newsboy.hominem.localhost',
  ],
}));

vi.mock('../auth/better-auth', () => ({
  betterAuthServer: {
    api: { getSession: mocks.getSession },
    handler: mocks.handler,
  },
}));

vi.mock('../env', () => ({
  env: {
    API_URL: 'http://localhost:4040',
  },
}));

vi.mock('../application/billing.runtime', () => ({
  billingRules: () => ({}),
}));

vi.mock('../application/billing.service', () => ({
  billingState: mocks.billingState,
}));

import { loginRoutes } from './login';

const oauthQuery = new URLSearchParams({
  client_id: 'codex',
  redirect_uri: 'http://localhost:61531/callback',
  response_type: 'code',
  state: 'state-123',
}).toString();

function createApp() {
  return new Hono().route('/', loginRoutes);
}

function billingState(plan = 'taster') {
  return {
    plan,
    subscription: null,
    membership: null,
    limits: {
      aiTokensPerMonth: 1_000_000,
      chatMessagesPerMonth: 50,
      skillCallsPerMonth: 500,
    },
    usage: { chatMessages: 0, skillCalls: 0 },
    periodStart: '2026-12-01T00:00:00.000Z',
  };
}

describe('API login route', () => {
  beforeEach(() => {
    mocks.getSession.mockReset();
    mocks.handler.mockReset();
    mocks.billingState.mockReset();
    mocks.getSession.mockResolvedValue(null);
    mocks.billingState.mockResolvedValue(billingState());
  });

  it('renders the API-hosted OTP form for an OAuth authorization request', async () => {
    const response = await createApp().request(`http://localhost/login?${oauthQuery}`);

    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('<div id="root">');
    expect(html).toContain('/src/routes/login/app/entries/login.tsx');
    expect(html).toContain('"step":"email"');
    expect(mocks.getSession).toHaveBeenCalledOnce();
  });

  it('rejects a login request without a valid OAuth authorization query', async () => {
    const response = await createApp().request('http://localhost/login');

    expect(response.status).toBe(400);
    await expect(response.text()).resolves.toContain(
      'Open the sign-in link from the app or client you came from.',
    );
  });

  it('renders the OTP form for an allow-listed app redirect request', async () => {
    const next = encodeURIComponent('https://career.ponti.io/work');
    const response = await createApp().request(`http://localhost/login?next=${next}`);

    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('<div id="root">');
    expect(html).toContain('/src/routes/login/app/entries/login.tsx');
  });

  it('renders the OTP form for a Newsboy return URL', async () => {
    const next = encodeURIComponent('https://newsboy.hominem.localhost/health');
    const response = await createApp().request(`http://localhost/login?next=${next}`);

    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('/src/routes/login/app/entries/login.tsx');
  });

  it('rejects an app redirect request to a non-allow-listed origin', async () => {
    const next = encodeURIComponent('https://evil.example/steal');
    const response = await createApp().request(`http://localhost/login?next=${next}`);

    expect(response.status).toBe(400);
  });

  it('serves the Hominem logo used by the auth card', async () => {
    const response = await createApp().request('http://localhost/logo.hominem.500x500.webp');

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/webp');
    expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(0);
  });

  it('renders Vite development entries for the login page', async () => {
    const response = await createApp().request(`http://localhost/login?${oauthQuery}`);

    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('/@vite/client');
    expect(html).toContain('/src/routes/login/app/entries/login.tsx');
  });

  it('serves static assets with cache validators and no HEAD body', async () => {
    const getResponse = await createApp().request('http://localhost/logo.hominem.500x500.webp');
    const etag = getResponse.headers.get('etag');
    const notModifiedResponse = await createApp().request(
      'http://localhost/logo.hominem.500x500.webp',
      { headers: { 'if-none-match': etag! } },
    );
    const headResponse = await createApp().request('http://localhost/logo.hominem.500x500.webp', {
      method: 'HEAD',
    });

    expect(etag).toBeTruthy();
    expect(notModifiedResponse.status).toBe(304);
    expect(headResponse.status).toBe(getResponse.status);
    expect(headResponse.body).toBeNull();
  });

  it('sends the OTP through Better Auth and advances to verification', async () => {
    mocks.handler.mockResolvedValue(new Response(null, { status: 200 }));
    const response = await createApp().request('http://localhost/login/send', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ email: 'mcp@example.com', resume: oauthQuery }).toString(),
    });

    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toContain('step=otp');
    const request = mocks.handler.mock.calls[0]?.[0];
    expect(request.url).toContain('/api/auth/email-otp/send-verification-otp');
    await expect(request.json()).resolves.toEqual({ email: 'mcp@example.com', type: 'sign-in' });
  });

  it('keeps Better Auth session cookies while resuming OAuth authorization', async () => {
    mocks.handler.mockResolvedValue(
      new Response(null, {
        headers: {
          location: 'http://127.0.0.1:60693/callback/complete',
          'set-cookie': 'better-auth.session_token=session-token; Path=/; HttpOnly',
        },
        status: 302,
      }),
    );
    const response = await createApp().request('http://localhost/login/verify', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        email: 'mcp@example.com',
        resume: oauthQuery,
        otp: '123456',
      }).toString(),
    });

    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toContain('/api/auth/oauth2/authorize?');
    expect(response.headers.get('set-cookie')).toContain('better-auth.session_token=session-token');
    const request = mocks.handler.mock.calls[0]?.[0];
    expect(request.url).toContain('/api/auth/sign-in/email-otp');
  });

  it('renders a signed-out state when no browser session exists', async () => {
    const response = await createApp().request('http://localhost/logout');

    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('"signedOut":true');
    expect(html).toContain('/src/routes/login/app/entries/logout.tsx');
  });

  it('clears the Better Auth session and renders the logout confirmation', async () => {
    mocks.handler.mockResolvedValue(
      new Response(null, {
        headers: {
          'set-cookie': 'better-auth.session_token=; Max-Age=0; Path=/; HttpOnly',
        },
        status: 200,
      }),
    );

    const response = await createApp().request('http://localhost/logout', { method: 'POST' });

    expect(response.status).toBe(200);
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0');
    const html = await response.text();
    expect(html).toContain('"signedOut":true');
    const request = mocks.handler.mock.calls[0]?.[0];
    expect(request.url).toContain('/api/auth/sign-out');
  });

  it('redirects to the login page after sign-out when a next is given', async () => {
    mocks.handler.mockResolvedValue(
      new Response(null, {
        headers: {
          'set-cookie': 'better-auth.session_token=; Max-Age=0; Path=/; HttpOnly',
        },
        status: 200,
      }),
    );
    const next = 'http://localhost:4040/login?next=http%3A%2F%2Flocalhost%3A4040%2Fauth%2Fsettings';

    const response = await createApp().request('http://localhost/logout', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ next }).toString(),
    });

    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(next);
    // the cleared session cookie still travels with the redirect
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0');
    const request = mocks.handler.mock.calls[0]?.[0];
    expect(request.url).toContain('/api/auth/sign-out');
  });

  it('sends a signed-out browser straight to the signed-out login landing', async () => {
    const next = encodeURIComponent('https://career.ponti.io/work');
    const response = await createApp().request(`http://localhost/logout?next=${next}`);

    expect(response.status).toBe(303);
    const location = new URL(response.headers.get('location') ?? '');
    expect(location.origin + location.pathname).toBe('http://localhost/login');
    expect(location.searchParams.get('next')).toBe('https://career.ponti.io/work');
    expect(location.searchParams.get('signed_out')).toBe('1');
    expect(mocks.handler).not.toHaveBeenCalled();
  });

  it('keeps GET /logout?next read-only for a signed-in browser and auto-submits a POST page', async () => {
    mocks.getSession.mockResolvedValue({ user: { id: 'user-1' } });
    const next = encodeURIComponent('https://career.ponti.io/work');

    const response = await createApp().request(`http://localhost/logout?next=${next}`);

    expect(response.status).toBe(200);
    // no sign-out call: GET must never mutate the session
    expect(mocks.handler).not.toHaveBeenCalled();
    const html = await response.text();
    expect(html).toContain('/src/routes/login/app/entries/logout.tsx');
    expect(html).toContain('"signedOut":false');
    expect(html).toContain('signed_out=1');
    expect(html).toContain('career.ponti.io');
  });

  it('ignores an untrusted next on GET /logout and falls back to the signed-out page', async () => {
    const next = encodeURIComponent('https://evil.example.com/steal');
    const response = await createApp().request(`http://localhost/logout?next=${next}`);

    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('"signedOut":true');
    expect(html).not.toContain('evil.example.com');
  });

  it('names the app on the login page after a signed-out return', async () => {
    const next = encodeURIComponent('https://career.ponti.io/work');
    const response = await createApp().request(`http://localhost/login?next=${next}&signed_out=1`);

    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('"app":"Career"');
    expect(html).toContain('"signedOut":true');
  });

  it('redirects the legacy settings page to the account route', async () => {
    const response = await createApp().request('http://localhost/auth/settings');
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/account');
  });

  it('serves the login page for a request-origin resume (portless-style next)', async () => {
    const next = encodeURIComponent('http://localhost/account');
    const response = await createApp().request(`http://localhost/login?next=${next}`);

    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('/src/routes/login/app/entries/login.tsx');
  });

  it('renders the account page with the current plan card for a signed-in session', async () => {
    mocks.getSession.mockResolvedValue({
      user: { id: 'u1', name: 'Ada Lovelace', email: 'ada@example.com' },
    });

    const response = await createApp().request('http://localhost/account');

    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('<div id="root">');
    expect(html).toContain('"name":"Ada Lovelace"');
    expect(html).toContain('"email":"ada@example.com"');
    expect(html).toContain('"currentPlan":');
    expect(html).toContain('"key":"taster"');
    expect(html).toContain('"action":{"kind":"note","text":"Your current plan."}');
    expect(html).toContain('"unlimitedPlan":false');
    expect(html).toContain('/src/routes/login/app/entries/settings.tsx');
    expect(mocks.billingState).toHaveBeenCalledOnce();
  });

  it('marks Osmium accounts as unlimited so the account page hides Plans', async () => {
    mocks.getSession.mockResolvedValue({
      user: { id: 'u1', name: 'Ada Lovelace', email: 'ada@example.com' },
    });
    mocks.billingState.mockResolvedValue(billingState('osmium'));

    const response = await createApp().request('http://localhost/account');
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(html).toContain('"key":"osmium"');
    expect(html).toContain('"unlimitedPlan":true');
  });

  it('passes an active paid plan to the account page with its cancel action', async () => {
    mocks.getSession.mockResolvedValue({
      user: { id: 'u1', name: 'Ada Lovelace', email: 'ada@example.com' },
    });
    mocks.billingState.mockResolvedValue({
      ...billingState('core'),
      subscription: {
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
      },
      limits: {
        aiTokensPerMonth: 3_900_000,
        chatMessagesPerMonth: null,
        skillCallsPerMonth: null,
      },
    });

    const response = await createApp().request('http://localhost/account');
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(html).toContain('"key":"core"');
    expect(html).toContain('"variant":"core"');
    expect(html).toContain('"action":{"kind":"cancel","label":"Cancel"}');
    expect(html).toContain('Renews 14 January 2027.');
  });

  it('signs the app web view in with a one-time token, then lands on the account page', async () => {
    const reply = new Response('{}', { status: 200 });
    reply.headers.append('set-cookie', 'better-auth.session_token=abc; Path=/; HttpOnly');
    mocks.handler.mockResolvedValue(reply);

    const response = await createApp().request('http://localhost/auth/open?token=one-time');

    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('http://localhost/account?app=1');
    expect(response.headers.get('set-cookie')).toContain('better-auth.session_token=abc');
    expect(response.headers.get('cache-control')).toBe('no-store');
    const request = mocks.handler.mock.calls[0]?.[0];
    expect(new URL(request?.url ?? '').pathname).toBe('/api/auth/one-time-token/verify');
    expect(await request?.json()).toEqual({ token: 'one-time' });
  });

  it('sets no cookie for a bad one-time token and still lands on the account page', async () => {
    mocks.handler.mockResolvedValue(new Response('{}', { status: 400 }));
    const response = await createApp().request('http://localhost/auth/open?token=nope');
    expect(response.status).toBe(303);
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(response.headers.get('location')).toBe('http://localhost/account?app=1');
  });

  it('redirects signed-out visitors to hosted login with an AI-usage resume', async () => {
    const response = await createApp().request('http://localhost/account/usage/ai');

    expect(response.status).toBe(303);
    const location = response.headers.get('location');
    expect(location).toContain('/login?');
    expect(decodeURIComponent(location ?? '')).toContain('http://localhost/account/usage/ai');
  });

  it('renders the AI-usage page for a signed-in session and serves its bundle', async () => {
    mocks.getSession.mockResolvedValue({
      user: { id: 'u1', name: 'Ada Lovelace', email: 'ada@example.com' },
    });

    const response = await createApp().request('http://localhost/account/usage/ai');

    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('<div id="root">');
    expect(html).toContain('"unlimitedPlan":false');
    expect(html).toContain('/src/routes/login/app/entries/settings-ai.tsx');
  });

  it('passes the unlimited plan flag to the AI usage and settings section pages', async () => {
    mocks.getSession.mockResolvedValue({
      user: { id: 'u1', name: 'Ada Lovelace', email: 'ada@example.com' },
    });
    mocks.billingState.mockResolvedValue(billingState('osmium'));

    for (const path of [
      '/account/usage/ai',
      '/account/usage/ai/footprint',
      '/account/connections',
      '/account/data',
    ]) {
      const response = await createApp().request(`http://localhost${path}`);
      expect(response.status).toBe(200);
      expect(await response.text()).toContain('"unlimitedPlan":true');
    }
  });

  it('redirects the legacy AI settings URL to account usage', async () => {
    const response = await createApp().request('http://localhost/auth/settings/ai');
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/account/usage/ai');
  });

  it('updates the profile name through Better Auth', async () => {
    mocks.handler.mockResolvedValue(
      new Response(JSON.stringify({ status: true }), {
        headers: {
          'content-type': 'application/json',
          'set-cookie': 'better-auth.session_token=refreshed; Path=/; HttpOnly',
        },
        status: 200,
      }),
    );

    const response = await createApp().request('http://localhost/auth/settings/profile', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ name: 'Ada Lovelace' }).toString(),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ status: true });
    expect(response.headers.get('set-cookie')).toContain('refreshed');
    const request = mocks.handler.mock.calls[0]?.[0];
    expect(request.url).toContain('/api/auth/update-user');
    await expect(request.json()).resolves.toEqual({ name: 'Ada Lovelace' });
  });

  it('rejects an empty profile name', async () => {
    const response = await createApp().request('http://localhost/auth/settings/profile', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ name: '   ' }).toString(),
    });

    expect(response.status).toBe(400);
    expect(mocks.handler).not.toHaveBeenCalled();
  });
});
