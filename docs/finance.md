# Finance facts

Each line points to the code or test that proves it. Plans and tasks live in Linear.

## Ingest

- A bank row matches stored rows by the bank's own ID first, then by the natural key:
  `packages/finance/src/provider-append.ts`, `packages/finance/src/provider-append.test.ts`.
- A re-sync never rewrites a posted row. Pending rows follow the bank until they post:
  `packages/finance/src/provider-append.ts`, `services/api/src/mcp/tools/finance-sync.test.ts`.
- Rows that don't resolve to exactly one of the user's accounts are held and named:
  `routeRow` in `packages/finance/src/ingest.ts`, `packages/finance/src/finance.ingest.test.ts`.
- A bank row routes by the bank's account ID first. A Plaid row can fall back to the mask,
  unless two connected accounts share it: same function and test.
- Each Plaid bank has its own saved connection and checkpoint, and one that fails doesn't stop
  the others: `packages/cli/src/plaid-items.ts`, `packages/cli/src/wealth.ts`,
  `packages/cli/src/wealth.test.ts`.
- Plaid Link asks for US and UK banks, 730 days of history, and statement data only where
  offered. Connecting the same accounts twice is refused:
  `packages/cli/src/agent/connectors/plaid/client.ts`, `packages/cli/tests/agent/plaid.test.ts`.
- Moving an account off a Plaid bank account ID releases its stored transaction IDs, so a
  reconnected bank claims them instead of adding copies: `releaseProviderIds` in
  `packages/finance/src/provider-append.ts`, `services/api/src/mcp/tools/finance-sync.test.ts`.
- While Plaid is still loading a bank's history, a sync warns, keeps its Plaid checkpoint and
  treats no missing row as cancelled: `packages/cli/src/wealth.ts`,
  `packages/cli/src/wealth.test.ts`.
- A bank row also claims an unclaimed row with the same account, amount and currency, dated within
  two days and sharing a name word: `planMatches` in `packages/finance/src/provider-append.ts`,
  `services/api/src/mcp/tools/finance-sync.test.ts`.
- Plaid's test bank syncs end to end into the local stack, and a repeat adds nothing:
  `packages/cli/scripts/sandbox-sync.sh`.
- Rules are learned from history, added to the doctrine and applied to old rows by one server
  operation each: `packages/finance/src/doctrine-rules.ts`,
  `services/api/src/mcp/tools/finance-doctrine-bulk.test.ts`.
- A backfill never replaces a value a person set and never creates a category:
  `services/api/src/mcp/tools/finance-doctrine-bulk.test.ts`.
- `finance link` pairs or creates accounts for Starling and Plaid:
  `packages/cli/src/finance-link.ts`, `packages/cli/src/finance-link.test.ts`.
- A sync that can save no row because none has an account fails:
  `packages/cli/src/wealth.ts`, `packages/cli/src/wealth.test.ts`.
- Merchants are classified from the user's sync doctrine. There's no built-in merchant map:
  `categorize` in `packages/finance/src/ingest.ts`.

## Categories

- Every category is created through `FinanceCategoryRepository.findOrCreate`. Names match
  ignoring case and surrounding spaces:
  `packages/db/src/services/finance/category.repository.ts` and its test.
- A new user gets the `personal-finance-v1` category set when their account is created. Existing
  users are not given it, and a failure there never blocks sign-up:
  `packages/finance/src/category-seed.ts`, `packages/finance/src/category-seed.integration.test.ts`,
  `services/api/src/auth/new-user-categories.integration.test.ts`.

## Money

- Decimal amounts become integer cents with `toCents`, which assumes two decimal places:
  `packages/finance/src/money.ts`.
