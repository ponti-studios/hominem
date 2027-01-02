import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { searchPlacesNear, type MapRegion } from '~/services/location/apple-maps';

const SEARCH_DEBOUNCE_MS = 250;
const MIN_QUERY_LENGTH = 2;

/** Apple Maps results around the part of the map in view when the words were typed. */
export function usePlaceSearch(query: string, readRegion: () => MapRegion) {
  const [search, setSearch] = useState<{ query: string; region: MapRegion } | null>(null);
  const trimmed = query.trim();
  const searchable = trimmed.length >= MIN_QUERY_LENGTH;

  useEffect(() => {
    if (!searchable) {
      return;
    }
    const timer = setTimeout(
      () => setSearch({ query: trimmed, region: readRegion() }),
      SEARCH_DEBOUNCE_MS,
    );
    return () => clearTimeout(timer);
  }, [readRegion, searchable, trimmed]);

  const active = searchable && search?.query === trimmed ? search : null;
  const { data, isError, refetch } = useQuery({
    queryKey: ['apple-maps', 'search', active?.query, active?.region],
    enabled: active !== null,
    gcTime: 0,
    retry: false,
    queryFn: async () => (active ? searchPlacesNear(active.query, active.region) : []),
  });
  return {
    results: active ? (data ?? []) : [],
    isSearching: searchable && !isError && (!active || data === undefined),
    isError: active !== null && isError,
    retry: refetch,
  };
}
