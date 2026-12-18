// The river's geometry: which rows and month headers the list shows, where each one sits, and how a
// touch on the rail maps to a place in the list. Plain functions, so each is tested on its own.

export type RiverMonth = { key: string; title: string; start: number; count: number };

type RiverItem =
  | { kind: 'head'; key: string; title: string }
  | { kind: 'row'; index: number; first: boolean; last: boolean };

/** Heights are fixed so the list can jump to any place exactly and the rail never has to guess. */
export const HEAD_H = 44;
export const ROW_H = 72;

export type River = {
  items: RiverItem[];
  /** Where each month's header sits in `items`. */
  heads: number[];
  /** Top of each item, and the total height as the last entry. */
  offsets: number[];
};

function layout(items: RiverItem[], heads: number[]): River {
  const offsets = [0];
  for (const item of items) {
    offsets.push(offsets[offsets.length - 1] + (item.kind === 'head' ? HEAD_H : ROW_H));
  }
  return { items, heads, offsets };
}

/** The whole list: a header for each month, then its facts. */
export function buildRiver(months: RiverMonth[]): River {
  const items: RiverItem[] = [];
  const heads: number[] = [];
  for (const month of months) {
    heads.push(items.length);
    items.push({ kind: 'head', key: month.key, title: month.title });
    for (let n = 0; n < month.count; n++) {
      items.push({
        kind: 'row',
        index: month.start + n,
        first: n === 0,
        last: n === month.count - 1,
      });
    }
  }
  return layout(items, heads);
}

/** A search: one header, then the matches in order. No matches means no items at all. */
export function buildSearch(matches: number): River {
  if (matches === 0) {
    return layout([], []);
  }
  const items: RiverItem[] = [{ kind: 'head', key: 'matches', title: 'Best matches' }];
  for (let n = 0; n < matches; n++) {
    items.push({ kind: 'row', index: n, first: n === 0, last: n === matches - 1 });
  }
  return layout(items, [0]);
}

/** The item whose top is at or above `y`: a binary search, so it is cheap on every scroll event. */
export function itemAtOffset(offsets: number[], y: number): number {
  let low = 0;
  let high = offsets.length - 2;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (offsets[mid] <= y) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return Math.max(0, low);
}

/** The month a place in the list belongs to (an index into `heads`). */
export function monthOfItem(heads: number[], item: number): number {
  let low = 0;
  let high = heads.length - 1;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (heads[mid] <= item) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return low;
}

/** Where the thumb sits, 0 at the top of the rail and 1 at the bottom. Months get equal room, so a
 * quiet month is not a sliver and a busy one is not a long wait. */
export function railPosition(river: River, item: number): number {
  const months = river.heads.length;
  if (months === 0) {
    return 0;
  }
  const month = monthOfItem(river.heads, item);
  const end = month + 1 < months ? river.heads[month + 1] : river.items.length;
  const span = Math.max(1, end - river.heads[month] - 1);
  const within = Math.min(1, (item - river.heads[month]) / span);
  return Math.min(1, (month + within) / months);
}

/** The place in the list a spot on the rail points at. */
export function railItem(river: River, position: number): number {
  const months = river.heads.length;
  if (months === 0) {
    return 0;
  }
  const scaled = Math.min(Math.max(position, 0), 1) * months;
  const month = Math.min(months - 1, Math.floor(scaled));
  const end = month + 1 < months ? river.heads[month + 1] : river.items.length;
  const span = Math.max(1, end - river.heads[month] - 1);
  return river.heads[month] + Math.round((scaled - month) * span);
}

/** Whether the list is long enough to be worth a rail: more than two screens. */
export function needsRail(count: number, screenHeight: number): boolean {
  return count * ROW_H > screenHeight * 2;
}

export type Piece = { text: string; hit: boolean };

/** A fact's text cut into the parts that match what was typed (shown in mint) and the rest. */
export function highlight(text: string, query: string): Piece[] {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return [{ text, hit: false }];
  }
  const lower = text.toLowerCase();
  const pieces: Piece[] = [];
  let from = 0;
  for (;;) {
    const at = lower.indexOf(needle, from);
    if (at < 0) {
      break;
    }
    if (at > from) {
      pieces.push({ text: text.slice(from, at), hit: false });
    }
    pieces.push({ text: text.slice(at, at + needle.length), hit: true });
    from = at + needle.length;
  }
  if (from < text.length) {
    pieces.push({ text: text.slice(from), hit: false });
  }
  return pieces.length > 0 ? pieces : [{ text, hit: false }];
}
