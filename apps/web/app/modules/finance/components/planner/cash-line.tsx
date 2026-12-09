import { toneText, type Tone } from '~/components/design';
import { addDays } from '~/modules/finance/lib/plan';

const WIDTH = 600;
const HEIGHT = 180;
const PAD = { left: 4, right: 4, top: 12, bottom: 24 };

type Props = {
  /** Cash on each day, starting today. */
  points: readonly number[];
  reserve: number;
  /** YYYY-MM-DD of the first point. */
  from: string;
  /** Day the line first goes wrong, and how wrong. */
  marker: { day: number; tone: Tone } | null;
};

/** Cash over the coming months, the reserve as a dashed line, and the first bad day marked. */
export function CashLine({ points, reserve, from, marker }: Props) {
  const last = points.length - 1;
  const low = Math.min(...points, reserve, 0);
  const high = Math.max(...points, reserve);
  const span = high - low || 1;
  const x = (day: number) => PAD.left + ((WIDTH - PAD.left - PAD.right) * day) / Math.max(last, 1);
  const y = (value: number) =>
    PAD.top + (HEIGHT - PAD.top - PAD.bottom) * (1 - (value - low) / span);

  const line = points
    .map((value, day) => `${day === 0 ? 'M' : 'L'}${x(day).toFixed(1)} ${y(value).toFixed(1)}`)
    .join(' ');

  // A label on the first of each month inside the window.
  const months = Array.from({ length: last + 1 }, (_, day) => addDays(from, day))
    .map((date, day) => ({ date, day }))
    .filter(({ date }) => date.endsWith('-01'));

  const markerTone = marker?.tone ?? 'ok';

  return (
    <svg
      aria-label="Projected cash over the next six months"
      className="h-auto w-full text-foreground"
      role="img"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
    >
      {reserve > 0 ? (
        <line
          className="stroke-muted-foreground"
          strokeDasharray="4 4"
          x1={PAD.left}
          x2={WIDTH - PAD.right}
          y1={y(reserve)}
          y2={y(reserve)}
        />
      ) : null}
      {low < 0 ? (
        <line className="stroke-border" x1={PAD.left} x2={WIDTH - PAD.right} y1={y(0)} y2={y(0)} />
      ) : null}
      <path d={line} fill="none" stroke="currentColor" strokeWidth={2} />
      {marker ? (
        <circle
          className={`fill-current ${toneText[markerTone]}`}
          cx={x(marker.day)}
          cy={y(points[marker.day] ?? 0)}
          r={5}
        />
      ) : null}
      {months.map(({ date, day }) => (
        <text
          className="fill-muted-foreground"
          fontSize={11}
          key={date}
          textAnchor="middle"
          x={x(day)}
          y={HEIGHT - 6}
        >
          {new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', {
            month: 'short',
            timeZone: 'UTC',
          })}
        </text>
      ))}
    </svg>
  );
}
