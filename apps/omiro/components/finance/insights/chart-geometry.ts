const PAD = 8;

export type ChartValues = readonly (number | null)[];

/** Maps amounts to heights. Zero is always in view, so a bar's length is its amount. */
export function amountScale(values: ChartValues, height: number) {
  const known = values.filter((value) => value !== null);
  const bottom = Math.min(0, ...known);
  const span = Math.max(0, ...known) - bottom || 1;
  return (value: number) => PAD + (height - PAD * 2) * (1 - (value - bottom) / span);
}

/** The middle of each of `count` equal columns. */
export const columnCentre = (index: number, count: number, width: number) =>
  ((index + 0.5) * width) / count;

export function columnAt(x: number, count: number, width: number) {
  return Math.min(count - 1, Math.max(0, Math.floor((x / width) * count)));
}

/** An SVG path through the known values; a gap in them is a gap in the line. */
export function linePath(values: ChartValues, width: number, toY: (value: number) => number) {
  let drawing = false;
  return values
    .flatMap((value, index) => {
      if (value === null) {
        drawing = false;
        return [];
      }
      const command = drawing ? 'L' : 'M';
      drawing = true;
      const x = columnCentre(index, values.length, width);
      return [`${command}${x.toFixed(1)} ${toY(value).toFixed(1)}`];
    })
    .join(' ');
}
