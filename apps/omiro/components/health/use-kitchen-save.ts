import { isObject } from '@hominem/utils';
import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import { Keyboard } from 'react-native';

import type { KitchenEditRequest } from '~/services/health/health-types';
import { didServerReject, useApplyKitchenEdit } from '~/services/health/use-health-kitchen';

export function messageFor(error: unknown, fallback: string) {
  return isObject(error) && typeof error.message === 'string' && error.message
    ? error.message
    : fallback;
}

/**
 * Applies one kitchen edit at a time. An edit whose result is unknown (network drop) keeps its
 * idempotency id, so retrying the same request cannot double-apply it.
 */
export function useKitchenSave() {
  const applyEdit = useApplyKitchenEdit();
  const lock = useRef(false);
  const pending = useRef<{ key: string; id: string } | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Resolves true when the edit saved, so callers can close their sheet.
  const save = async (operation: () => KitchenEditRequest): Promise<boolean> => {
    if (lock.current) {
      return false;
    }
    lock.current = true;
    setBusy(true);
    try {
      const request = operation();
      const key = JSON.stringify(request);
      if (pending.current && pending.current.key !== key) {
        setError('A previous save is unconfirmed. Retry it before making another change.');
        return false;
      }
      const id = pending.current?.id ?? randomUUID();
      pending.current = { id, key };
      await applyEdit.mutateAsync({ id, request });
      pending.current = undefined;
      setError('');
      Keyboard.dismiss();
      return true;
    } catch (err) {
      if (didServerReject(err)) {
        pending.current = undefined;
      }
      setError(messageFor(err, 'Couldn’t save. Try again.'));
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  return { busy, error, save, setError };
}
