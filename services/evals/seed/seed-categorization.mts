// Ledger for the mcp-categorization suite, written through the real MCP endpoint into a freshly
// reset eval account. Run by `just evals live-categorization`.
import { write } from './categorization-client.mts';

await write('finance_account_create', {
  name: 'Checking',
  currencyCode: 'GBP',
  accountType: 'checking',
});

// Bean Counter agrees with itself, Mixed Mart doesn't, Corner Roastery only has a saved rule.
const rows: Array<[merchant: string, category?: string]> = [
  ['Bean Counter', 'Dining'],
  ['Bean Counter', 'Dining'],
  ['Bean Counter'],
  ['Mixed Mart', 'Shopping'],
  ['Mixed Mart', 'Pets'],
  ['Mixed Mart'],
  ['Corner Roastery'],
];
for (const [index, [description, category]] of rows.entries()) {
  await write('finance_transaction_upsert', {
    postedOn: `2026-10-${String(index + 1).padStart(2, '0')}`,
    account: 'Checking',
    description,
    amountCents: -(400 + index),
    currencyCode: 'GBP',
    category,
    source: 'copilot-money',
    externalId: `eval-categorization-${index}`,
  });
}

await write('finance_doctrine_extend', {
  includeSuggestions: false,
  merchantRules: [{ matchMode: 'exact', pattern: 'Corner Roastery', category: 'Dining' }],
});
console.log(`seeded ${rows.length} transactions and one rule`);
