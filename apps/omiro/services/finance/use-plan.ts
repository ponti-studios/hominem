import {
  lowestPoint,
  lowTone,
  projectCash,
  starterPlan,
  type PlanItem,
  type PlanRepeat,
} from '@hominem/utils/finance';
import { randomUUID } from 'expo-crypto';
import { z } from 'zod';

import { createSavedValue } from '~/services/storage/saved-value';

import type { AffordabilityContext } from './insights-schema';

const REPEATS = ['once', 'weekly', 'biweekly', 'monthly'] as const satisfies readonly PlanRepeat[];

const planSchema = z.object({
  /** Null until the first edit: the plan is then the usual income and spending. */
  items: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        amount: z.number(),
        date: z.iso.date(),
        repeat: z.enum(REPEATS),
      }),
    )
    .nullable(),
  /** Null follows the balance Finance has. */
  cash: z.number().nullable(),
  reserve: z.number(),
});

type SavedPlan = z.infer<typeof planSchema>;

const EMPTY: SavedPlan = { items: null, cash: null, reserve: 0 };

// A plan per currency, so its amounts are never read in another one. It stays on this phone.
const savedPlans = createSavedValue<Record<string, SavedPlan>>({
  key: 'finance-plans-v1',
  schema: z.record(z.string(), planSchema),
  fallback: {},
});

export const clearSavedPlans = () => savedPlans.set({});

/** Where cash goes from today if `items` is all that happens. Null until the cash is known. */
export function projectPlan(
  { cash, reserve, today }: { cash: number | null; reserve: number; today: string },
  items: readonly PlanItem[],
) {
  if (cash === null) {
    return null;
  }
  const points = projectCash({ cash, items, from: today });
  const low = lowestPoint(points, today);
  return { low, points, tone: lowTone(low, reserve) };
}

export function usePlan(context: AffordabilityContext | undefined) {
  const plans = savedPlans.use();
  const currency = context?.currencyCode ?? '';
  const today = context?.asOfDate ?? '';
  const saved = plans[currency] ?? EMPTY;
  const items =
    saved.items ??
    starterPlan(today, context?.monthlyIncome ?? null, context?.monthlyExpenses ?? null);

  const save = (patch: Partial<SavedPlan>) =>
    savedPlans.set({ ...plans, [currency]: { ...saved, ...patch } });

  return {
    cash: saved.cash ?? context?.startingCash ?? null,
    items,
    reserve: saved.reserve,
    today,
    addItem: (item: Omit<PlanItem, 'id'>) =>
      save({ items: [...items, { id: randomUUID(), ...item }] }),
    updateItem: (item: PlanItem) =>
      save({ items: items.map((current) => (current.id === item.id ? item : current)) }),
    removeItem: (id: string) => save({ items: items.filter((item) => item.id !== id) }),
    setCash: (cash: number | null) => save({ cash }),
    setReserve: (reserve: number) => save({ reserve }),
    reset: () => save(EMPTY),
  };
}
