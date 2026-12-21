/**
 * TLA-ts model of the adopt/insert protocol in `src/provider-append.ts`
 * (`appendProviderTransactions`), run from packages/finance with: npx tla models/provider-append.tla.ts -noTE
 *
 * What is modeled (and traceable to the code):
 *  - `plan`   = `storedRows` + `planMatches`: a sync reads a snapshot and picks one unclaimed
 *               stored row (externalId null / sheet: / released:) for its bank transaction, or
 *               finds it already known, or decides to insert.
 *  - `commit` = the per-adopt `db.transaction()` UPDATE guarded by `where externalId = <snapshot>`
 *               (compare-and-set, `claimStoredRow`). A lost CAS re-plans against fresh rows; a row
 *               with no unclaimed look-alike goes to `importSheetTransactions`, whose insert is
 *               backed by the unique (owner, account, source, externalId) index (conflicts do
 *               nothing).
 *  - Plan and commit are separate steps because another sync can run between them.
 *
 * Bounds: 2 stored sheet rows (one per real transaction, so any extra row is a double count),
 * 2 overlapping syncs, each syncing one of the bank ids A or B. Same account, same money for
 * A and B (so the money-key fallback can pair either bank id with either row).
 *
 * Left out: pending/posted transitions, `near` fuzzy matching, `released:` ids, warnings, dryRun,
 * multiple accounts, amount changes.
 */
type Bank = 'A' | 'B';
type Ext = 'none' | Bank;
type SyncId = 0 | 1;

// -1: not planned yet / no unclaimed row found. Otherwise an index into `rows`.
let rows: { ext: Ext }[] = [{ ext: 'none' }, { ext: 'none' }];
let phase: ('idle' | 'planned' | 'done')[] = ['idle', 'idle'];
let bank: Bank[] = ['A', 'A'];
let pick: number[] = [-1, -1];
let known: boolean[] = [false, false];

export const plan = (sync: SyncId, target: Bank) => {
  if (phase[sync] !== 'idle') return;
  bank[sync] = target;
  const alreadyStored = rows.some((row) => row.ext === target);
  known[sync] = alreadyStored;
  pick[sync] = alreadyStored ? -1 : rows.findIndex((row) => row.ext === 'none');
  phase[sync] = 'planned';
};

export const commit = (sync: SyncId) => {
  if (phase[sync] !== 'planned') return;
  const target = bank[sync];
  let claimed = known[sync];
  if (!claimed && pick[sync] >= 0 && rows[pick[sync]].ext === 'none') {
    // CAS: UPDATE ... WHERE id = stored.id AND externalId IS NULL
    rows[pick[sync]].ext = target;
    claimed = true;
  }
  if (!claimed && pick[sync] >= 0) {
    // CAS lost a race: `claimStoredRow` returned false, so the row goes back through
    // `planMatches` against fresh rows (up to MAX_CLAIM_ATTEMPTS; unbounded here).
    phase[sync] = 'idle';
    return;
  }
  if (!claimed && !rows.some((row) => row.ext === target)) {
    // insert; the unique index makes a second insert of the same bank id a no-op
    rows.push({ ext: target });
  }
  phase[sync] = 'done';
};

// Safety: the unique index means a bank id is never stored twice.
export const bankIdsUnique = () =>
  !(
    rows.filter((row) => row.ext === 'A').length > 1 ||
    rows.filter((row) => row.ext === 'B').length > 1
  );

// Safety: a sync never inserts a new row while an unclaimed look-alike row is still sitting
// there (that is a double count, and nothing later heals it: the bank id is now "known").
export const noDoubleCount = () => rows.length === 2 || rows.every((row) => row.ext !== 'none');
