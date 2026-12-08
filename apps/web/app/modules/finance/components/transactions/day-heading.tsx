import { listHeadingClass } from '~/components/design/lists';
import { formatDayHeading } from '~/modules/finance/lib/overview';

/** Sits in the ledger between rows and names the day the rows below posted. */
export function DayHeading({ date }: { date: string }) {
  return (
    <li className={listHeadingClass}>
      <h3>{formatDayHeading(date)}</h3>
    </li>
  );
}
