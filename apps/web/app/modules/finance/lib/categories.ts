type Category = { id: string; name: string; transactionCount: number };

const nameKey = (name: string) => name.trim().toLowerCase();

export const isUncategorized = (name: string) => nameKey(name) === 'uncategorized';

/**
 * Categories that share a name. The one with the most transactions is the keeper, so the
 * fewest rows move when they're merged.
 */
export function duplicateCategories<T extends Category>(categories: readonly T[]) {
  const byName = new Map<string, T[]>();
  for (const category of categories) {
    if (isUncategorized(category.name)) continue;
    const key = nameKey(category.name);
    byName.set(key, [...(byName.get(key) ?? []), category]);
  }
  return [...byName.values()].flatMap((group) => {
    const [keep, ...extras] = group.toSorted((a, b) => b.transactionCount - a.transactionCount);
    return keep && extras.length > 0 ? [{ keep, extras }] : [];
  });
}

export const transactionsLabel = (count: number) =>
  count === 1 ? '1 transaction' : `${count} transactions`;
