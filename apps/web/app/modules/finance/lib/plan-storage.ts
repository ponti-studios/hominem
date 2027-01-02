import type { PlanItem, PlanRepeat } from '@hominem/utils/finance';

/** What's remembered between visits: the rows, and the two numbers she may have changed. */
export type SavedPlan = { items: PlanItem[]; cash?: string; reserve?: string };

const KEY = 'hominem:finance:planner:v1';
const REPEATS: readonly PlanRepeat[] = ['once', 'weekly', 'biweekly', 'monthly'];

function isRepeat(value: unknown): value is PlanRepeat {
  return REPEATS.some((repeat) => repeat === value);
}

function field(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined;
}

function parseItem(value: unknown): PlanItem | null {
  const id = field(value, 'id');
  const name = field(value, 'name');
  const amount = field(value, 'amount');
  const date = field(value, 'date');
  const repeat = field(value, 'repeat');
  if (typeof id !== 'string' || typeof name !== 'string' || typeof date !== 'string') return null;
  if (typeof amount !== 'number' || !Number.isFinite(amount) || !isRepeat(repeat)) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  return { id, name, amount, date, repeat };
}

/** Reads a saved plan, ignoring anything that isn't one (old versions, hand edits, corruption). */
export function loadPlan(storage: Pick<Storage, 'getItem'>): SavedPlan | null {
  try {
    const raw = storage.getItem(KEY);
    if (!raw) return null;
    const data: unknown = JSON.parse(raw);
    const items = field(data, 'items');
    const cash = field(data, 'cash');
    const reserve = field(data, 'reserve');
    if (!Array.isArray(items)) return null;
    return {
      items: items.map(parseItem).filter((item): item is PlanItem => item !== null),
      ...(typeof cash === 'string' ? { cash } : {}),
      ...(typeof reserve === 'string' ? { reserve } : {}),
    };
  } catch {
    return null;
  }
}

export function savePlan(storage: Pick<Storage, 'setItem'>, plan: SavedPlan) {
  try {
    storage.setItem(KEY, JSON.stringify(plan));
  } catch {
    // Private windows and full storage refuse; the plan then lasts for this visit only.
  }
}

export function clearPlan(storage: Pick<Storage, 'removeItem'>) {
  try {
    storage.removeItem(KEY);
  } catch {
    // Nothing saved, nothing to clear.
  }
}
