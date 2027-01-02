import { describe, expect, it, vi } from 'vitest';

vi.mock('~/constants', () => ({ WEB_BASE_URL: 'https://web.hominem.localhost' }));

const { redirectSystemPath } = await import('~/app/+native-intent');

describe('native Time intents', () => {
  it('rewrites task deep links to the Tasks list route', () => {
    expect(redirectSystemPath({ initial: true, path: 'time/task/task-1' })).toBe(
      '/(protected)/(tabs)/tasks',
    );
  });

  it('rewrites the old unscheduled-tasks link to the Tasks tab', () => {
    expect(redirectSystemPath({ initial: true, path: 'time/unscheduled' })).toBe(
      '/(protected)/(tabs)/tasks',
    );
  });

  it('opens the Tasks tab with the composer ready for the New Task quick action', () => {
    expect(redirectSystemPath({ initial: false, path: 'task/add' })).toBe(
      '/(protected)/(tabs)/tasks?add=',
    );
  });

  it('carries the task title Siri collected to the Tasks composer', () => {
    expect(redirectSystemPath({ initial: false, path: 'task?add=Buy%20milk' })).toBe(
      '/(protected)/(tabs)/tasks?add=Buy%20milk',
    );
  });

  it('rewrites a seeded chat deep link to the blank New Chat route', () => {
    expect(redirectSystemPath({ initial: true, path: 'chat?seed=Hello' })).toBe(
      '/(protected)/new-chat?seed=Hello',
    );
  });

  it('rewrites event deep links to the canonical Time workspace route', () => {
    expect(redirectSystemPath({ initial: true, path: '/time/event/event-1' })).toBe(
      '/(protected)/time/event/event-1',
    );
  });

  it('rewrites an emailed code link to the login screen, keeping its query', () => {
    expect(redirectSystemPath({ initial: false, path: 'verify?email=a%40b.co&token=123456' })).toBe(
      '/(auth)?email=a%40b.co&token=123456',
    );
  });
});

describe('links to the web app', () => {
  const open = (path: string) =>
    redirectSystemPath({ initial: true, path: `https://web.hominem.localhost${path}` });

  it('opens an invite, a place and an account in the app', () => {
    const id = '01a254be-4cd2-7446-ac68-7d575a4e7501';
    expect(open('/share/invite/abc123')).toBe('/(protected)/places?invite=abc123');
    expect(open(`/places/${id}`)).toBe(`/(protected)/places/${id}`);
    expect(open('/finance/accounts/acct-1')).toBe('/(protected)/finance/accounts/acct-1');
  });

  it('falls back to the closest screen', () => {
    expect(open('/places/lists/list-1')).toBe('/(protected)/places');
    expect(open('/finance/planner?x=1')).toBe('/(protected)/finance');
    expect(open('/tasks/task-1')).toBe('/(protected)/(tabs)/tasks');
    expect(open('/')).toBe('/(protected)');
  });
});
