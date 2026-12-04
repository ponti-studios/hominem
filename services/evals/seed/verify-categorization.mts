// No model involved: proves the three bulk tools do the whole job over the real MCP endpoint,
// writes and confirmation included. Runs after the suite, on the ledger the seed made.
import assert from 'node:assert/strict';

import { read, write } from './categorization-client.mts';

const found = await read('finance_doctrine_suggest');
assert.deepEqual(found.totals, { merchantRules: 1, tagRules: 0 });
assert.deepEqual(found.coverage, { uncategorized: 3, coveredNow: 1, coveredWithSuggestions: 2 });

const saved = await write('finance_doctrine_extend', {});
assert.deepEqual(saved.added, { merchantRules: 1, tagRules: 0 });

const preview = await write('finance_recategorize', { dryRun: true });
assert.equal(preview.confirmed, false);
assert.equal(preview.matched, 2);
assert.equal(preview.updated, 0);

const applied = await write('finance_recategorize', { dryRun: false });
assert.equal(applied.confirmed, true, 'a real backfill must go through confirmation');
assert.equal(applied.updated, 2);

const after = await read('finance_doctrine_suggest');
assert.deepEqual(after.coverage, { uncategorized: 1, coveredNow: 0, coveredWithSuggestions: 0 });
console.log('categorization tools verified over MCP: 3 calls to learn, save and backfill');
