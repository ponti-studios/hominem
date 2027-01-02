import type { projectPlan } from '~/services/finance/use-plan';

import { formatFinanceMoney } from '../finance-format';
import { shortDay } from './insights-format';
import { Figure, TONES } from './parts';

/** The planner's answer. It repeats beside every control that can change it. */
export function LowPointFigure({
  currency,
  projection: { low, tone },
  reading,
  testID,
}: {
  currency: string;
  projection: NonNullable<ReturnType<typeof projectPlan>>;
  /** Another day to show in its place, while one is being read off the chart. */
  reading?: { amount: number; date: string } | undefined;
  testID: string;
}) {
  const lowLabel = low.day === 0 ? 'Lowest today' : `Lowest on ${shortDay(low.date)}`;
  return (
    <Figure
      label={reading ? shortDay(reading.date) : lowLabel}
      testID={testID}
      tone={reading ? 'foreground' : TONES[tone]}
      value={formatFinanceMoney(reading ? reading.amount : low.amount, currency)}
    />
  );
}
