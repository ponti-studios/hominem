import { CategoryGlyph } from '~/components/design/category-glyph';

// Same families the glyph colors follow, in the order the picker shows them.
const FAMILIES: [string, string[]][] = [
  ['Home', ['housing', 'home', 'utilities', 'internet & phone']],
  ['Food', ['groceries', 'dining out', 'dining']],
  ['Getting around', ['transportation', 'transport', 'fuel', 'vehicle']],
  ['Health & care', ['healthcare', 'health', 'insurance', 'personal care']],
  ['Shopping', ['shopping', 'household', 'furniture & appliances', 'clothing', 'electronics']],
  ['Fun & travel', ['entertainment', 'subscriptions', 'travel']],
  ['Family & learning', ['education', 'childcare', 'pet care', 'pets']],
  ['Giving, tax & services', ['gifts & donations', 'taxes', 'professional services']],
  [
    'Money',
    ['income', 'savings', 'investments', 'transfers', 'debt payments', 'bank fees', 'adjustments'],
  ],
];

// Anything the user named themselves.
const OTHER = FAMILIES.length;

function familyIndex(name: string) {
  const key = name.trim().toLowerCase();
  const index = FAMILIES.findIndex(([, names]) => names.includes(key));
  return index === -1 ? OTHER : index;
}

/** Categories as picker rows: grouped by family, each with its glyph. */
export function categorySheetOptions(categories: readonly { id: string; name: string }[]) {
  return categories
    .map((category) => ({ category, family: familyIndex(category.name) }))
    .sort((a, b) => a.family - b.family)
    .map(({ category: { id, name }, family }) => ({
      value: id,
      label: name,
      group: FAMILIES[family]?.[0] ?? 'Other',
      leading: <CategoryGlyph name={name} />,
    }));
}
