/**
 * Finance package. Postgres (app.finance_*) is the system of record. The old standalone `pfin`
 * SQLite pipeline is retired; only its domain logic was ported, not its schema. What came across:
 * Copilot sign rules (income is always a credit; transfer and unknown-type rows are default-negated
 * and flagged needsReview, never silently signed), `recurring` as a column on finance_transactions
 * (truthy when non-empty and not the string `false`; runway needs it), ledger-native reconciliation
 * (reconcile.ts: a dated `adjustment` plug, sub-cent gaps no-op, a second same-day adjustment needs
 * `force`), live runway (runway.ts computeLedgerRunway; assumptions are arguments, not config),
 * diagnostics (findTransferPairs, getValidationGates), and composite-key import dedup.
 *
 * Import dedup must stay composite-key aware (account, date, amount, description), never
 * source-string aware, or a Copilot export overlapping backfilled history re-imports rows.
 *
 * Deliberately NOT restored, and not to come back without a named reader: finance_account_labels,
 * finance_tax_*, finance_statement_periods, a merchants table, categories.parent_id (hierarchy
 * lives in app.tags), integer row ids, the UNLINKED placeholder account (unresolved rows go to the
 * import plan's unresolvedGroups and invalidRows), and a `pfin`-style CLI.
 *
 * The Finance browser import destination and its scoped routes were removed by product direction.
 * Shared import parsing and the finance_transactions_import MCP tool remain. Restoring a browser
 * import flow needs explicit product approval. Forecasts are single-currency and disclose the
 * currencies they exclude; conversion is out of scope.
 *
 * Sheet mirror: a sheet-side push calls finance_transactions_import with mode "append" and the
 * column contract in sheet-csv.ts (accounting amounts, TRUE/FALSE flags, comma tags, Order # into
 * notes). Every row needs source plaid, starling or copilot-money; anything else, including manual,
 * is rejected as invalid_source. Existing provider rows keep their category, tags and notes unless
 * the caller sets overwriteAnnotations. Replace mode also needs iUnderstand: true.
 */
export * from './calculations';
export * from './contracts';
export * from './category-seed';
export * from './utils';
export * from './accounts';
export * from './categories';
export * from './transactions';
export * from './transaction-money';
export * from './institutions';
export * from './monthly-summary';
export * from './analytics';
export * from './reports';
export * from './rules';
export * from './taxonomy';
export * from './data-ops';
export * from './diagnostics';
export * from './reconcile';
export * from './runway';
export * from './sheet-backfill';
export * from './sheet-csv';
export * from './provider-append';
export * from './sheet-import';
export * from './sheet-push';
export * from './sheet-verify';
export * from './import';
export * from './finance.doctrine.schema';
export * from './ingest';
export * from './doctrine-rules';
