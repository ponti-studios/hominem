import { buildHostedLoginUrl } from '@ponti-studios/auth/shared/redirect-policy';

import { serverEnv } from './env.server';

export const webAuthConfig = {
  allowedPrefixes: [
    '/',
    '/tasks',
    '/chat',
    '/collections',
    '/finance',
    '/career',
    '/places',
    '/proactivity',
    '/p',
    '/account',
    '/settings',
    '/usage',
  ],
  fallback: '/tasks',
} as const;

export function safeHostedLoginUrl(next?: string | null) {
  return buildHostedLoginUrl({
    apiBaseUrl: serverEnv.VITE_PUBLIC_API_URL,
    appOrigin: serverEnv.PUBLIC_APP_URL,
    next,
    fallback: webAuthConfig.fallback,
    allowedPrefixes: webAuthConfig.allowedPrefixes,
  });
}
