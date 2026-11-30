# Finance facts

Each line points to the code or test that proves it. Plans and tasks live in Linear.

## Ingest

- A bank row matches stored rows by the bank's own ID first, then by the natural key:
  `packages/finance/src/provider-append.ts`, `packages/finance/src/provider-append.test.ts`.
- A re-sync never rewrites a posted row. Pending rows follow the bank until they post:
  `packages/finance/src/provider-append.ts`, `services/api/src/mcp/tools/finance-sync.test.ts`.
- Rows that don't resolve to exactly one of the user's accounts are held and named:
  `routeRow` in `packages/finance/src/ingest.ts`, `packages/finance/src/finance.ingest.test.ts`.
- Merchants are classified from the user's sync doctrine. There's no built-in merchant map:
  `categorize` in `packages/finance/src/ingest.ts`.

## Categories

- Every category is created through `FinanceCategoryRepository.findOrCreate`. Names match
  ignoring case and surrounding spaces:
  `packages/db/src/services/finance/category.repository.ts` and its test.
- `seedFinanceCategories` can add the `personal-finance-v1` set. Nothing calls it yet:
  `packages/finance/src/category-seed.ts`, `packages/finance/src/category-seed.integration.test.ts`.

## Money

- Decimal amounts become integer cents with `toCents`, which assumes two decimal places:
  `packages/finance/src/money.ts`.
