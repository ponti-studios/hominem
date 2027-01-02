import type { HonoClient } from '@hominem/rpc';
import { useApiClient } from '@hominem/rpc/react';
import {
  type QueryClient,
  type QueryKey,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';

type CareerClient = HonoClient['api']['career'];

interface CareerPage<T> {
  items: T[];
  next: string | null;
}

/** A career list, read a page at a time and handed over flat. */
export function useCareerPages<T>(
  queryKey: QueryKey,
  read: (career: CareerClient, query: { cursor?: string; limit: string }) => Promise<CareerPage<T>>,
) {
  const client = useApiClient();
  return useInfiniteQuery({
    queryKey,
    initialPageParam: '',
    queryFn: ({ pageParam }) =>
      read(client.api.career, { limit: '50', ...(pageParam ? { cursor: pageParam } : {}) }),
    getNextPageParam: (page) => page.next,
    select: (data) => data.pages.flatMap((page) => page.items),
  });
}

/**
 * Refreshing is never awaited: a screen that closes when its write succeeds would be unmounted by
 * then, and its own callback would not run.
 */
export function useCareerWrite<Input, Output>(
  write: (career: CareerClient, input: Input) => Promise<Output>,
  {
    onWritten,
    stale = [],
  }: {
    onWritten?: (queryClient: QueryClient, output: Output) => void;
    stale?: readonly QueryKey[];
  },
) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Input) => write(client.api.career, input),
    onSuccess: (output) => {
      onWritten?.(queryClient, output);
      for (const queryKey of stale) {
        void queryClient.invalidateQueries({ queryKey });
      }
    },
  });
}
