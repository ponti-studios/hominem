import { queryKeys, useApiClient } from '@hominem/rpc/react';
import type {
  CollectionItem,
  CreateCollectionInput,
  UpdateCollectionInput,
} from '@hominem/rpc/types';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';

import { useDebouncedValue } from '~/hooks/use-debounced-value';

import {
  collectionDetailSchema,
  collectionMembershipSchema,
  collectionPageSchema,
  noteSearchPageSchema,
  savedCollectionSchema,
  type CollectionDetail,
} from './collections-schema';

const PAGE_SIZE = '50';

export function useCollectionPages() {
  const client = useApiClient();
  return useInfiniteQuery({
    queryKey: queryKeys.collections.pages,
    initialPageParam: undefined,
    queryFn: async ({ pageParam }: { pageParam: string | undefined }) => {
      const response = await client.api.collections.$get({
        query: { limit: PAGE_SIZE, ...(pageParam ? { cursor: pageParam } : {}) },
      });
      return collectionPageSchema.parse(await response.json());
    },
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    select: (data) => data.pages.flatMap((page) => page.collections),
  });
}

export function useCollection(id: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.collections.detail(id),
    queryFn: async () => {
      const response = await client.api.collections[':collectionId'].$get({
        param: { collectionId: id },
      });
      return collectionDetailSchema.parse(await response.json());
    },
  });
}

/** The ids of the collections that hold one thing. */
export function useCollectionsHolding(entityType: CollectionItem['entityType'], entityId: string) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.collections.membership,
    queryFn: async () => {
      const response = await client.api.collections.membership.$get();
      return collectionMembershipSchema.parse(await response.json()).membership;
    },
    select: (membership) =>
      new Set(
        membership
          .filter((link) => link.entityType === entityType && link.entityId === entityId)
          .map((link) => link.collectionId),
      ),
  });
}

export function useNoteSearch(text: string) {
  const client = useApiClient();
  const query = useDebouncedValue(text, 250);
  return useInfiniteQuery({
    queryKey: queryKeys.notes.search(query),
    enabled: query.length > 0,
    initialPageParam: undefined,
    queryFn: async ({ pageParam }: { pageParam: string | undefined }) => {
      const response = await client.api.notes.search.$get({
        query: { limit: '20', query, ...(pageParam ? { cursor: pageParam } : {}) },
      });
      return noteSearchPageSchema.parse(await response.json());
    },
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    placeholderData: (previous) => previous,
    select: (data) => data.pages.flatMap((page) => page.notes),
  });
}

/** What changes when a collection appears or goes. An open detail is about to close, so it stays. */
function refreshLists(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: queryKeys.collections.pages });
  void queryClient.invalidateQueries({ queryKey: queryKeys.collections.membership });
}

export function useCreateCollection() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateCollectionInput) => {
      const response = await client.api.collections.$post({ json: input });
      return savedCollectionSchema.parse(await response.json()).collection;
    },
    onSuccess: () => refreshLists(queryClient),
  });
}

export function useUpdateCollection(collectionId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: UpdateCollectionInput) => {
      const response = await client.api.collections[':collectionId'].$patch({
        param: { collectionId },
        json: input,
      });
      return savedCollectionSchema.parse(await response.json()).collection;
    },
    onSuccess: (collection) => {
      queryClient.setQueryData<CollectionDetail>(
        queryKeys.collections.detail(collectionId),
        (detail) => detail && { ...detail, collection },
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.collections.pages });
    },
  });
}

export function useDeleteCollection(collectionId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await client.api.collections[':collectionId'].$delete({ param: { collectionId } });
    },
    onSuccess: () => refreshLists(queryClient),
  });
}

export function useLeaveCollection(collectionId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await client.api.collections[':collectionId'].leave.$post({ param: { collectionId } });
    },
    onSuccess: () => refreshLists(queryClient),
  });
}

interface SetItemInput {
  collectionId: string;
  entityId: string;
  entityType: CollectionItem['entityType'];
  included: boolean;
}

/** Puts something in a collection or takes it out. */
export function useSetCollectionItem() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ collectionId, entityId, entityType, included }: SetItemInput) => {
      const items = client.api.collections[':collectionId'].items;
      if (included) {
        await items.$post({ param: { collectionId }, json: { entityId, entityType } });
      } else {
        await items[':entityType'][':entityId'].$delete({
          param: { collectionId, entityId, entityType },
        });
      }
    },
    // Waited for, so a row's check never falls back to its old state in between.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.collections.all }),
  });
}
