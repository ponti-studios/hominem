import { usePathname, useRouter } from 'expo-router';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type PropsWithChildren,
} from 'react';
import { AppState } from 'react-native';

import { useNetworkStatus } from '~/hooks/use-network-status';
import { useAuth } from '~/services/auth/auth-provider';
import { getContentRoute } from '~/services/navigation/routes';
import { isNewChatPath } from '~/services/watch/watch-activity';

import type { OutboxContainer } from '../core/types';
import { getOutboxRuntime, setOutboxAcceptedHandler } from './outbox-runtime';

interface OutboxContextValue {
  accountId: string;
  container: OutboxContainer;
}

const OutboxContext = createContext<OutboxContextValue | null>(null);

export function OutboxProvider({ children }: PropsWithChildren) {
  const { currentUser } = useAuth();
  const accountId = currentUser?.id;
  const router = useRouter();
  const pathname = usePathname();
  const { isOnline } = useNetworkStatus();
  const { container } = getOutboxRuntime();

  useEffect(() => {
    setOutboxAcceptedHandler(({ target, acceptance }) => {
      if (target.kind !== 'new-chat' || !isNewChatPath(pathname)) {
        return;
      }
      router.replace(getContentRoute('chat', acceptance.chatId));
    });
    return () => setOutboxAcceptedHandler(null);
  }, [pathname, router]);

  useEffect(() => {
    if (!accountId || !isOnline) {
      return;
    }
    void container.resume();
  }, [accountId, container, isOnline]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' && isOnline) {
        void container.resume();
      }
    });
    return () => subscription.remove();
  }, [container, isOnline]);

  const value = useMemo<OutboxContextValue | null>(
    () => (accountId ? { accountId, container } : null),
    [accountId, container],
  );

  if (!value) {
    return <>{children}</>;
  }

  return <OutboxContext.Provider value={value}>{children}</OutboxContext.Provider>;
}

export function useOutbox(): OutboxContextValue {
  const value = useContext(OutboxContext);
  if (!value) {
    throw new Error('useOutbox must be used within OutboxProvider');
  }
  return value;
}

export function useOutboxOperations() {
  const { accountId, container } = useOutbox();
  const subscribe = useCallback(
    (listener: () => void) => container.subscribe(listener),
    [container],
  );
  const getSnapshot = useCallback(() => container.snapshot(accountId), [accountId, container]);
  const operations = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const retry = useCallback((operationId: string) => container.retry(operationId), [container]);
  const discard = useCallback((operationId: string) => container.discard(operationId), [container]);
  return { accountId, operations, retry, discard };
}
