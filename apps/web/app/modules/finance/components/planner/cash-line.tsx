import { type Tone, toneText } from '@ponti-studios/ui/feedback';
import { useState, type PointerEvent } from 'react';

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

type FocusPoint = { day: number; amount: number };

function buildGeometry(points: readonly number[], reserve: number) {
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
  return { last, bottom, x, y, line, plotWidth };
}

// The first of each month inside the window, and "Today" at the start.
function buildMonths(from: string, last: number) {
  return Array.from({ length: last + 1 }, (_, day) => ({ day, date: addDays(from, day) }))
    .filter(({ date, day }) => date.endsWith('-01') && day > 10)
    .map(({ date, day }) => ({
      day,
      label: new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', {
        month: 'short',
        timeZone: 'UTC',
      }),
    }));
}

function dayAtPointer(event: PointerEvent<SVGSVGElement>, last: number, plotWidth: number) {
  const box = event.currentTarget.getBoundingClientRect();
  const viewX = ((event.clientX - box.left) / box.width) * WIDTH;
  const ratio = (viewX - PAD.left) / plotWidth;
  return Math.min(last, Math.max(0, Math.round(ratio * last)));
}

function focusPoint(focusDay: number | null, points: readonly number[]): FocusPoint | null {
  if (focusDay === null) return null;
  return { day: focusDay, amount: points[focusDay] ?? 0 };
}

function lowLabelPlacement(lowDay: number, last: number, lowY: number) {
  const anchor: 'end' | 'start' | 'middle' =
    lowDay > last - 12 ? 'end' : lowDay < 12 ? 'start' : 'middle';
  const labelY = lowY > HEIGHT - PAD.bottom - 14 ? lowY - 10 : lowY + 18;
  return { anchor, labelY };
}

function ReserveLine({
  reserve,
  currencyCode,
  y,
}: {
  reserve: number;
  currencyCode: string;
  y: (value: number) => number;
}) {
  if (reserve <= 0) return null;
  return (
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
  );
}

function ZeroLine({ bottom, y }: { bottom: number; y: (value: number) => number }) {
  if (bottom >= 0) return null;
  return (
    <line className="stroke-border" x1={PAD.left} x2={WIDTH - PAD.right} y1={y(0)} y2={y(0)} />
  );
}

function LowMarker({
  focus,
  low,
  lowPoint,
  last,
  x,
  y,
  currencyCode,
}: {
  focus: FocusPoint | null;
  low: Props['low'];
  lowPoint: number;
  last: number;
  x: (day: number) => number;
  y: (value: number) => number;
  currencyCode: string;
}) {
  const { anchor, labelY } = lowLabelPlacement(low.day, last, y(lowPoint));
  return (
    <>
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
          textAnchor={anchor}
          x={x(low.day)}
          y={labelY}
        >
          {formatCurrency(lowPoint, currencyCode)}
        </text>
      )}
    </>
  );
}

function FocusMarker({
  focus,
  last,
  from,
  currencyCode,
  x,
  y,
}: {
  focus: FocusPoint | null;
  last: number;
  from: string;
  currencyCode: string;
  x: (day: number) => number;
  y: (value: number) => number;
}) {
  if (!focus) return null;
  const onRight = focus.day > last / 2;
  return (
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
        textAnchor={onRight ? 'end' : 'start'}
        x={x(focus.day) + (onRight ? -6 : 6)}
        y={14}
      >
        {shortDate(addDays(from, focus.day))} · {formatCurrency(focus.amount, currencyCode)}
      </text>
    </>
  );
}

function MonthLabels({
  months,
  x,
}: {
  months: { day: number; label: string }[];
  x: (day: number) => number;
}) {
  return (
    <>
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
    </>
  );
}

/**
 * Cash over the coming months with the reserve as a dashed line. The lowest day is marked and
 * labelled; touch or hover anywhere to read any day's cash.
 */
export function CashLine({ points, reserve, currencyCode, from, low }: Props) {
  const [focusDay, setFocusDay] = useState<number | null>(null);
  const { last, bottom, x, y, line, plotWidth } = buildGeometry(points, reserve);
  const months = buildMonths(from, last);
  const focus = focusPoint(focusDay, points);
  const lowPoint = points[low.day] ?? 0;

  return (
    <svg
      aria-label="Projected cash over the next three months. Touch to read a day."
      className="h-auto w-full text-foreground"
      onPointerDown={(event) => setFocusDay(dayAtPointer(event, last, plotWidth))}
      onPointerLeave={(event) => event.pointerType === 'mouse' && setFocusDay(null)}
      onPointerMove={(event) =>
        event.pointerType === 'mouse' || event.buttons
          ? setFocusDay(dayAtPointer(event, last, plotWidth))
          : undefined
      }
      role="img"
      style={{ touchAction: 'pan-y' }}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
    >
      <ReserveLine reserve={reserve} currencyCode={currencyCode} y={y} />
      <ZeroLine bottom={bottom} y={y} />
      <path d={line} fill="none" stroke="currentColor" strokeWidth={2} />

      <LowMarker
        focus={focus}
        low={low}
        lowPoint={lowPoint}
        last={last}
        x={x}
        y={y}
        currencyCode={currencyCode}
      />
      <FocusMarker focus={focus} last={last} from={from} currencyCode={currencyCode} x={x} y={y} />

      <text className="fill-muted-foreground" fontSize={11} x={PAD.left} y={HEIGHT - 6}>
        Today
      </text>
      <MonthLabels months={months} x={x} />
    </svg>
  );
}
