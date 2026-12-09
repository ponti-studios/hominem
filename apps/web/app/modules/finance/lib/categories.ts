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

/** What to say once a change lands. `names` maps ids to names from before the change. */
export function doneMessage(
  change:
    | { type: 'create'; name: string }
    | { type: 'rename'; id: string; name: string }
    | { type: 'merge'; fromIds: string[]; intoId: string }
    | { type: 'delete'; id: string },
  names: ReadonlyMap<string, string>,
) {
  if (change.type === 'create') return `Added ${change.name}.`;
  if (change.type === 'rename') return `Renamed to ${change.name}.`;
  if (change.type === 'delete') return `Deleted ${names.get(change.id)}.`;
  const into = names.get(change.intoId) ?? '';
  const from = names.get(change.fromIds[0] ?? '') ?? '';
  return nameKey(from) === nameKey(into)
    ? `Combined the ${into} categories.`
    : `Merged ${from} into ${into}.`;
}
