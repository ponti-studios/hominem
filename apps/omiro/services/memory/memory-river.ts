export type RiverMonth = { key: string; title: string; start: number; count: number };

type RiverItem =
  | { kind: 'head'; key: string; title: string }
  | { kind: 'row'; index: number; first: boolean; last: boolean };

export const HEAD_H = 44;
export const ROW_H = 72;

export type River = {
  items: RiverItem[];
  heads: number[];
  offsets: number[];
};

function layout(items: RiverItem[], heads: number[]): River {
  const offsets = [0];
  for (const item of items) {
    offsets.push(offsets[offsets.length - 1] + (item.kind === 'head' ? HEAD_H : ROW_H));
  }
  return { items, heads, offsets };
}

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

export function needsRail(count: number, screenHeight: number): boolean {
  return count * ROW_H > screenHeight * 2;
}

export type Piece = { text: string; hit: boolean };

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
