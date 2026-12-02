/**
 * Names offered in the category picker to someone who doesn't have them yet. Nothing is copied to a
 * user: a category row is created only when they pick one, through `findOrCreate`.
 *
 * "Uncategorized" (the fallback) and "Adjustments" (balance plugs) are left out on purpose. The
 * picker hides both, so suggesting them would only create rows nobody can choose.
 */
export const STARTER_CATEGORY_NAMES = [
  'Income',
  'Housing',
  'Utilities',
  'Internet & Phone',
  'Groceries',
  'Dining Out',
  'Transportation',
  'Fuel',
  'Vehicle',
  'Healthcare',
  'Insurance',
  'Personal Care',
  'Household',
  'Furniture & Appliances',
  'Clothing',
  'Electronics',
  'Entertainment',
  'Subscriptions',
  'Travel',
  'Education',
  'Childcare',
  'Pet Care',
  'Gifts & Donations',
  'Taxes',
  'Professional Services',
  'Bank Fees',
  'Debt Payments',
  'Investments',
  'Savings',
  'Transfers',
] as const;

// The same identity rule `FinanceCategoryRepository` uses: ignore case and surrounding spaces.
const sameName = (name: string) => name.trim().toLowerCase();

/** The starter names this user doesn't have yet, in the starter order. */
export function suggestStarterCategories(ownedNames: readonly string[]): string[] {
  const owned = new Set(ownedNames.map(sameName));
  return STARTER_CATEGORY_NAMES.filter((name) => !owned.has(sameName(name)));
}
