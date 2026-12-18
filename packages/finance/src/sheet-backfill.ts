import type { SheetImportSummary, SheetTransactionInput } from './sheet-import';

export const SHEET_BACKFILL_BATCH_SIZE = 1000;

export interface SheetBackfillCall {
  mode: 'append' | 'replace';
  dryRun?: boolean;
  iUnderstand?: boolean;
}

export type SheetBatchCaller = (
  batch: SheetTransactionInput[],
  call: SheetBackfillCall,
) => Promise<SheetImportSummary>;

export interface SheetBackfillTotals {
  received: number;
  upserted: number;
  created: number;
  updated: number;
  rejected: Array<{ index: number; reason: SheetImportSummary['rejected'][number]['reason'] }>;
}

export interface SheetBackfillResult {
  batches: number;
  totals: SheetBackfillTotals;
  failed: { batch: number; message: string } | null;
}

function emptyTotals(): SheetBackfillTotals {
  return { received: 0, upserted: 0, created: 0, updated: 0, rejected: [] };
}

export async function runSheetBackfill(
  rows: SheetTransactionInput[],
  options: { mode: 'append' | 'replace'; dryRun?: boolean; iUnderstand?: boolean },
  caller: SheetBatchCaller,
): Promise<SheetBackfillResult> {
  const totals = emptyTotals();
  let batches = 0;
  for (let offset = 0; offset < rows.length; offset += SHEET_BACKFILL_BATCH_SIZE) {
    const batch = rows.slice(offset, offset + SHEET_BACKFILL_BATCH_SIZE);
    let summary: SheetImportSummary;
    try {
      summary = await caller(batch, {
        mode: offset === 0 ? options.mode : 'append',
        ...(options.dryRun !== undefined ? { dryRun: options.dryRun } : {}),
        ...(options.iUnderstand !== undefined ? { iUnderstand: options.iUnderstand } : {}),
      });
    } catch (error) {
      return {
        batches,
        totals,
        failed: {
          batch: batches,
          message: error instanceof Error ? error.message : String(error),
        },
      };
    }
    batches += 1;
    totals.received += summary.received;
    totals.upserted += summary.upserted;
    totals.created += summary.created;
    totals.updated += summary.updated;
    for (const rejection of summary.rejected) {
      totals.rejected.push({ index: rejection.index + offset, reason: rejection.reason });
    }
  }
  return { batches, totals, failed: null };
}
