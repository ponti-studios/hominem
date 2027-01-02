import { useEffect, useState } from 'react';

const SCREENFUL = 20;

/**
 * Pages through a list that shows only some of what each page holds. A list asks for more once per
 * length, so a page that adds nothing would end it early. This keeps asking until the rows wanted
 * are there or nothing is left.
 */
export function useFilledList({
  count,
  enabled = true,
  failed,
  fetchNextPage,
  hasNextPage,
  isFetchingNextPage,
}: {
  count: number;
  enabled?: boolean;
  failed: boolean;
  fetchNextPage: () => unknown;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
}) {
  const [wanted, setWanted] = useState(SCREENFUL);
  const wantsPage = enabled && count < wanted && hasNextPage && !isFetchingNextPage && !failed;
  useEffect(() => {
    if (wantsPage) {
      void fetchNextPage();
    }
  }, [fetchNextPage, wantsPage]);
  return () => {
    setWanted(count + SCREENFUL);
    if (failed && hasNextPage && !isFetchingNextPage) {
      void fetchNextPage();
    }
  };
}
