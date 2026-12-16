// How a note row is set on the All notes page: the newest title is the largest, the rest step down,
// and the ink fades toward the muted text color the further down the list a title sits.
export const NOTE_FADE_ROWS = 7;

export interface NoteRowType {
  fontSize: number;
  lineHeight: number;
  letterSpacing: number;
  lines: number;
  medium: boolean;
}

export function noteRowType(position: number): NoteRowType {
  return position === 0
    ? { fontSize: 34, lineHeight: 37, letterSpacing: -0.68, lines: 3, medium: true }
    : { fontSize: 24, lineHeight: 28, letterSpacing: -0.24, lines: 2, medium: false };
}

export function fadeAmount(position: number): number {
  return Math.min(Math.max(position, 0), NOTE_FADE_ROWS) / NOTE_FADE_ROWS;
}

function parseColor(value: string): [number, number, number] | null {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})([0-9a-f]{2})?$/i.exec(value.trim());
  if (hex?.[1]) {
    const digits =
      hex[1].length === 3
        ? hex[1]
            .split('')
            .map((digit) => digit + digit)
            .join('')
        : hex[1];
    return [
      Number.parseInt(digits.slice(0, 2), 16),
      Number.parseInt(digits.slice(2, 4), 16),
      Number.parseInt(digits.slice(4, 6), 16),
    ];
  }
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(value.trim());
  return rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : null;
}

// Mixes two theme colors; a color this cannot read leaves the first one untouched.
export function mixColor(from: string, to: string, amount: number): string {
  const start = parseColor(from);
  const end = parseColor(to);
  if (!start || !end) {
    return from;
  }
  const channel = (index: number) => {
    const value = Math.round(
      (start[index] ?? 0) + ((end[index] ?? 0) - (start[index] ?? 0)) * amount,
    );
    return value.toString(16).padStart(2, '0');
  };
  return ['#', channel(0), channel(1), channel(2)].join('');
}
