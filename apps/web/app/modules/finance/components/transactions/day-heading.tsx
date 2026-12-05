import { formatDayHeading } from '~/modules/finance/lib/overview';

/** Sits in the ledger between rows and names the day the rows below posted. */
export function DayHeading({ date }: { date: string }) {
  return (
    <li className="bg-muted/40 px-4 py-2 sm:px-5">
      <h3 className="text-xs font-medium text-muted-foreground">{formatDayHeading(date)}</h3>
    </li>
  );
}
