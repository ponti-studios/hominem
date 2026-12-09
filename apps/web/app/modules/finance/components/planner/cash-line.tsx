import { useState } from 'react';

import { toneText, type Tone } from '~/components/design';
import { formatCurrency } from '~/modules/finance/lib/number.utils';
import { addDays } from '~/modules/finance/lib/plan';
import { shortDate } from '~/modules/finance/lib/transfers';

const WIDTH = 600;
const HEIGHT = 200;
const PAD = { left: 4, right: 4, top: 26, bottom: 24 };

type Props = {
  /** Cash on each day, starting today. */
  points: readonly number[];
  reserve: number;
  currencyCode: string;
  /** YYYY-MM-DD of the first point. */
  from: string;
  /** The lowest day, and how worried to be about it. */
  low: { day: number; tone: Tone };
};

/**
 * Cash over the coming months with the reserve as a dashed line. The lowest day is marked and
 * labelled; touch or hover anywhere to read any day's cash.
 */
export function CashLine({ points, reserve, currencyCode, from, low }: Props) {
  const [focusDay, setFocusDay] = useState<number | null>(null);
  const last = points.length - 1;
  const bottom = Math.min(...points, reserve, 0);
  const top = Math.max(...points, reserve);
  const span = top - bottom || 1;
  const plotWidth = WIDTH - PAD.left - PAD.right;
  const x = (day: number) => PAD.left + (plotWidth * day) / Math.max(last, 1);
  const y = (value: number) =>
    PAD.top + (HEIGHT - PAD.top - PAD.bottom) * (1 - (value - bottom) / span);

  const line = points
    .map((value, day) => `${day === 0 ? 'M' : 'L'}${x(day).toFixed(1)} ${y(value).toFixed(1)}`)
    .join(' ');

  // The first of each month inside the window, and "Today" at the start.
  const months = Array.from({ length: last + 1 }, (_, day) => ({ day, date: addDays(from, day) }))
    .filter(({ date, day }) => date.endsWith('-01') && day > 10)
    .map(({ date, day }) => ({
      day,
      label: new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', {
        month: 'short',
        timeZone: 'UTC',
      }),
    }));

  const dayAt = (event: React.PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const viewX = ((event.clientX - box.left) / box.width) * WIDTH;
    const ratio = (viewX - PAD.left) / plotWidth;
    return Math.min(last, Math.max(0, Math.round(ratio * last)));
  };

  const lowPoint = points[low.day] ?? 0;
  const focus = focusDay === null ? null : { day: focusDay, amount: points[focusDay] ?? 0 };
  const labelAnchor = low.day > last - 12 ? 'end' : low.day < 12 ? 'start' : 'middle';
  const lowLabelY = y(lowPoint) > HEIGHT - PAD.bottom - 14 ? y(lowPoint) - 10 : y(lowPoint) + 18;

  return (
    <svg
      aria-label="Projected cash over the next three months. Touch to read a day."
      className="h-auto w-full text-foreground"
      onPointerDown={(event) => setFocusDay(dayAt(event))}
      onPointerLeave={(event) => event.pointerType === 'mouse' && setFocusDay(null)}
      onPointerMove={(event) =>
        event.pointerType === 'mouse' || event.buttons ? setFocusDay(dayAt(event)) : undefined
      }
      role="img"
      style={{ touchAction: 'pan-y' }}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
    >
      {reserve > 0 ? (
        <>
          <line
            className="stroke-muted-foreground"
            strokeDasharray="4 4"
            x1={PAD.left}
            x2={WIDTH - PAD.right}
            y1={y(reserve)}
            y2={y(reserve)}
          />
          <text
            className="fill-muted-foreground"
            fontSize={11}
            textAnchor="end"
            x={WIDTH - PAD.right}
            y={y(reserve) - 5}
          >
            {formatCurrency(reserve, currencyCode)} reserve
          </text>
        </>
      ) : null}
      {bottom < 0 ? (
        <line className="stroke-border" x1={PAD.left} x2={WIDTH - PAD.right} y1={y(0)} y2={y(0)} />
      ) : null}
      <path d={line} fill="none" stroke="currentColor" strokeWidth={2} />

      <circle
        className={`fill-current ${toneText[low.tone]}`}
        cx={x(low.day)}
        cy={y(lowPoint)}
        r={5}
      />
      {focus ? null : (
        <text
          className={`fill-current ${toneText[low.tone]}`}
          fontSize={12}
          fontWeight={600}
          textAnchor={labelAnchor}
          x={x(low.day)}
          y={lowLabelY}
        >
          {formatCurrency(lowPoint, currencyCode)}
        </text>
      )}

      {focus ? (
        <>
          <line
            className="stroke-muted-foreground"
            x1={x(focus.day)}
            x2={x(focus.day)}
            y1={PAD.top - 4}
            y2={HEIGHT - PAD.bottom}
          />
          <circle className="fill-foreground" cx={x(focus.day)} cy={y(focus.amount)} r={4} />
          <text
            className="fill-foreground"
            fontSize={13}
            fontWeight={600}
            textAnchor={focus.day > last / 2 ? 'end' : 'start'}
            x={x(focus.day) + (focus.day > last / 2 ? -6 : 6)}
            y={14}
          >
            {shortDate(addDays(from, focus.day))} · {formatCurrency(focus.amount, currencyCode)}
          </text>
        </>
      ) : null}

      <text className="fill-muted-foreground" fontSize={11} x={PAD.left} y={HEIGHT - 6}>
        Today
      </text>
      {months.map(({ day, label }) => (
        <text
          className="fill-muted-foreground"
          fontSize={11}
          key={day}
          textAnchor="middle"
          x={x(day)}
          y={HEIGHT - 6}
        >
          {label}
        </text>
      ))}
    </svg>
  );
}
