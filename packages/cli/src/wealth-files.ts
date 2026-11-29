import { readFile } from 'node:fs/promises';

import { z } from 'zod';

const amounts = z.record(z.string(), z.number());

// These mirror the server's input schemas, so a bad file gets named here instead of sinking the run.
export const lookInputsShape = z.strictObject({
  balance_floors: z.record(z.string(), z.number().nullable()).optional(),
  credit_limits_usd: amounts.optional(),
  salary: z
    .object({
      query: z.string().min(1),
      min_amount: z.number(),
      currency: z.string().min(1),
      lookback_days: z.number().int().nonnegative(),
      label: z.string(),
    })
    .optional(),
});

export const closeAnchorsShape = z.object({
  anchors: z
    .array(
      z.object({
        date: z.iso.date(),
        label: z.string(),
        totals: amounts.optional(),
        blended_gbp: z.number().optional(),
        basis: z.string(),
      }),
    )
    .optional(),
  tax_status: z.array(z.string()).optional(),
});

export const closeCacheShape = z.object({
  spending: z
    .object({
      categories: z
        .array(z.object({ categoryName: z.string(), currencyCode: z.string(), spent: z.number() }))
        .optional(),
    })
    .optional(),
});

export const manualAnchorsShape = z.record(z.string(), z.number().nonnegative());

export const cancellationWatchesShape = z.array(
  z.object({
    id: z.string().optional(),
    merchant: z.string().optional(),
    status: z.string().optional(),
    escalate_if: z.string().optional(),
  }),
);

/** Reads an optional local JSON file: absent is `{}`, unreadable or malformed is `{ error }`. */
export async function readLocal(path: string): Promise<{ value?: unknown; error?: string }> {
  let raw: string;
  try {
    raw = await readFile(path, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return {};
    return {
      error: `could not be read (${error instanceof Error && 'code' in error ? String(error.code) : 'unknown'})`,
    };
  }
  try {
    return { value: JSON.parse(raw) };
  } catch {
    return { error: 'is not valid JSON' };
  }
}

/** Like `readLocal`, but a file with the wrong shape is an `{ error }` too. Values never leak into it. */
export async function readShaped(
  path: string,
  shape: z.ZodType,
): Promise<{ value?: unknown; error?: string }> {
  const file = await readLocal(path);
  if (file.value === undefined) return file;
  const parsed = shape.safeParse(file.value);
  if (parsed.success) return { value: parsed.data };
  const where = parsed.error.issues[0]?.path.join('.');
  return { error: `has an unexpected shape${where ? ` (at ${where})` : ''}` };
}
