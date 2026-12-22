import { createContext, useContext, type Context } from 'react';

import type { HonoClient } from '../core/api-client';

export const HonoClientContext: Context<HonoClient | null> = createContext<HonoClient | null>(null);

export function useApiClient(): HonoClient {
  const client = useContext(HonoClientContext);
  if (!client) {
    throw new Error('useApiClient must be used within HonoProvider');
  }
  return client;
}
