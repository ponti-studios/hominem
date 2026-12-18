export type CallbackAction =
  | { kind: 'ignore' }
  | { kind: 'code'; code: string }
  | { kind: 'fail'; reason: string };

export function handleCallback(
  requestUrl: string,
  expectedState: string,
  provider = 'Google',
): CallbackAction {
  const url = new URL(requestUrl, 'http://127.0.0.1');
  if (url.pathname !== '/callback') return { kind: 'ignore' };
  if (url.searchParams.get('state') !== expectedState) return { kind: 'ignore' };
  const error = url.searchParams.get('error');
  if (error) return { kind: 'fail', reason: `${provider} returned ${error}` };
  const code = url.searchParams.get('code');
  return code ? { kind: 'code', code } : { kind: 'ignore' };
}
