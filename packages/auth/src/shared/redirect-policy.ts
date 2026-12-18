function normalizeRedirectPrefix(prefix: string) {
  const normalized = new URL(prefix, 'http://localhost').pathname;
  return normalized.endsWith('/') && normalized !== '/' ? normalized.slice(0, -1) : normalized;
}

function isAllowedRedirectPath(pathname: string, allowedPrefixes: readonly string[]) {
  for (const prefix of allowedPrefixes) {
    const normalizedPrefix = normalizeRedirectPrefix(prefix);
    if (pathname === normalizedPrefix) return true;
    if (normalizedPrefix !== '/' && pathname.startsWith(`${normalizedPrefix}/`)) return true;
  }
  return false;
}

type AuthRedirectResolution = {
  safeRedirect: string;
  rejectedReason: 'missing' | 'non_local' | 'protocol_relative' | 'disallowed' | null;
  rejectedPathname: string | null;
};

function getRejectedReason(next?: string) {
  if (!next || next.length === 0) {
    return 'missing';
  }
  if (!next.startsWith('/')) {
    return 'non_local';
  }
  if (next.startsWith('//')) {
    return 'protocol_relative';
  }
  return null;
}

export function resolveAuthRedirect(
  next: string | null | undefined,
  fallback: string,
  allowedPrefixes: readonly string[] = [fallback],
): AuthRedirectResolution {
  const rejectedReason = getRejectedReason(next ?? undefined);

  if (rejectedReason) {
    return {
      safeRedirect: fallback,
      rejectedReason,
      rejectedPathname: null,
    };
  }

  const url = new URL(next!, 'http://localhost');
  if (!isAllowedRedirectPath(url.pathname, allowedPrefixes)) {
    return {
      safeRedirect: fallback,
      rejectedReason: 'disallowed',
      rejectedPathname: url.pathname,
    };
  }

  return {
    safeRedirect: `${url.pathname}${url.search}${url.hash}`,
    rejectedReason: null,
    rejectedPathname: null,
  };
}

// Resume MCP/OIDC authorize on the API origin so the new session cookie is sent.
export function resolveOAuthResumeUrl(search: string, apiBaseUrl: string): string | null {
  const params = new URLSearchParams(search);
  const responseType = params.get('response_type');
  const clientId = params.get('client_id');
  const redirectUri = params.get('redirect_uri');

  if (responseType !== 'code' || !clientId || !redirectUri) {
    return null;
  }

  const url = new URL('/api/auth/oauth2/authorize', apiBaseUrl);
  url.search = search;
  return url.toString();
}

// Allowed origins are the only open-redirect guard; only the origin is checked.
export function resolveAppRedirectUrl(
  next: string | null | undefined,
  allowedOrigins: readonly string[],
): string | null {
  if (!next) return null;

  let url: URL;
  try {
    url = new URL(next);
  } catch {
    return null;
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (!allowedOrigins.includes(url.origin)) return null;

  return url.toString();
}

export function buildHostedLoginUrl(input: {
  apiBaseUrl: string;
  appOrigin: string;
  next: string | null | undefined;
  fallback: string;
  allowedPrefixes: readonly string[];
}): string {
  const { safeRedirect } = resolveAuthRedirect(input.next, input.fallback, input.allowedPrefixes);
  const returnUrl = new URL(safeRedirect, input.appOrigin);
  const loginUrl = new URL('/login', input.apiBaseUrl);
  loginUrl.searchParams.set('next', returnUrl.toString());
  return loginUrl.toString();
}
