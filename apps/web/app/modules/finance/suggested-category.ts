// A suggested category has no row yet. Its picker value is this prefix plus the name, and the row is
// created only when the person applies it.
const SUGGESTED_PREFIX = 'suggested:';

export const suggestedCategoryValue = (name: string) => `${SUGGESTED_PREFIX}${name}`;

/** Turns a picker value into a category id, creating the category first if it was only a suggestion. */
export async function resolveCategoryChoice(
  choice: string,
  create: (name: string) => Promise<string | null>,
): Promise<string> {
  if (!choice.startsWith(SUGGESTED_PREFIX)) return choice;
  const id = await create(choice.slice(SUGGESTED_PREFIX.length));
  if (!id) throw new Error('Could not create this category. Try again.');
  return id;
}
