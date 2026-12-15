import { useApiClient } from '@hominem/rpc/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';

import OmiroHealth from '~/modules/omiro-health';

import type { HealthWeight, HealthWorkout } from './health-types';
import {
  createHealthKitSyncer,
  type HealthKitRemote,
  type HealthKitSyncResult,
} from './healthkit-sync';
import { healthKeys } from './query-keys';

export function useHealthKitStatus() {
  return useQuery({
    queryKey: healthKeys.healthKitStatus(),
    queryFn: () => OmiroHealth.getAuthorizationStatus(),
    // The permission sheet is the only thing that changes it, and the connect mutation refreshes it.
    staleTime: Infinity,
  });
}

function useSyncer() {
  const client = useApiClient();
  return useMemo(() => {
    const remote: HealthKitRemote = {
      getCursor: async () => {
        const res = await client.api.health.healthkit.cursor.$get();
        return res.json();
      },
      push: async (batch) => {
        await client.api.health.healthkit.sync.$post({ json: batch });
      },
    };
    return createHealthKitSyncer(OmiroHealth, remote);
  }, [client]);
}

function useSyncMutation(run: 'sync' | 'connect') {
  const syncer = useSyncer();
  const queryClient = useQueryClient();
  return useMutation<HealthKitSyncResult>({
    mutationFn: () => (run === 'connect' ? syncer.connect() : syncer.sync()),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: healthKeys.healthKitStatus() });
      void queryClient.invalidateQueries({ queryKey: healthKeys.weights() });
      void queryClient.invalidateQueries({ queryKey: healthKeys.workouts() });
    },
  });
}

export function useHealthKitSync() {
  return useSyncMutation('sync');
}

export function useHealthKitConnect() {
  return useSyncMutation('connect');
}

/** Syncs once when the screen opens, if the person has already allowed access. */
export function useAutoHealthKitSync(status: string | undefined) {
  const { mutate } = useHealthKitSync();
  const ran = useRef(false);
  useEffect(() => {
    if (status === 'determined' && !ran.current) {
      ran.current = true;
      mutate();
    }
  }, [status, mutate]);
}

export function useHealthWeights() {
  const client = useApiClient();
  return useQuery<HealthWeight[]>({
    queryKey: healthKeys.weights(),
    queryFn: async () => {
      const res = await client.api.health.healthkit.weights.$get({ query: { limit: '90' } });
      const body = await res.json();
      return body.weights;
    },
  });
}

export function useHealthWorkouts() {
  const client = useApiClient();
  return useQuery<HealthWorkout[]>({
    queryKey: healthKeys.workouts(),
    queryFn: async () => {
      const res = await client.api.health.healthkit.workouts.$get({ query: { limit: '60' } });
      const body = await res.json();
      return body.workouts;
    },
  });
}
