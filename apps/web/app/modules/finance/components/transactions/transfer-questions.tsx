import { List } from '@ponti-studios/ui/data-display';
import { ActionDialog } from '@ponti-studios/ui/overlays';
import { useState } from 'react';

import { Button } from '~/components/ui/button';
import {
  useAnswerTransferPair,
  useTransferPairs,
} from '~/modules/finance/hooks/use-transfer-pairs';
import { formatExactCurrency } from '~/modules/finance/lib/number.utils';
import { shortDate } from '~/modules/finance/lib/transfers';

function Leg({
  label,
  leg,
}: {
  label: string;
  leg: { accountName: string; postedOn: string; description: string | null };
}) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0">
        <span className="block truncate">
          {leg.accountName} · {shortDate(leg.postedOn)}
        </span>
        {leg.description ? (
          <span className="block truncate text-muted-foreground">{leg.description}</span>
        ) : null}
      </dd>
    </>
  );
}

type LastAnswer = { ids: string[]; moved: boolean; amount: string; keepAsTransfer: string[] };

/**
 * Money moved between your own accounts shows up twice and counts as spending and income. When we
 * spot a likely one, we ask. Yes takes it out of both totals; No means we never ask again. The
 * last answer can be undone, because the two buttons sit under one thumb. The button only appears
 * when there's a question waiting.
 */
export function TransferQuestions() {
  const [open, setOpen] = useState(false);
  const { pairs } = useTransferPairs();
  const { answer, isPending, error } = useAnswerTransferPair();
  const [last, setLast] = useState<LastAnswer | null>(null);
  if (pairs.length === 0 && !open) return null;

  const say = ({ ids, moved, amount, keepAsTransfer }: LastAnswer) =>
    answer({ ids, moved }, () => setLast({ ids, moved, amount, keepAsTransfer }));

  return (
    <>
      <Button onClick={() => setOpen(true)} size="sm" variant="outline">
        Transfers
        <span className="tabular-nums text-muted-foreground">{pairs.length}</span>
      </Button>
      <ActionDialog
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setLast(null);
        }}
        open={open}
        title="Was this you moving money?"
      >
        {last ? (
          <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-muted py-1.5 pr-1.5 pl-4 text-sm">
            <p role="status">
              {last.moved ? `${last.amount} isn’t spending` : `${last.amount} stays as it was`}
            </p>
            <Button
              disabled={isPending}
              onClick={() => {
                const { ids, moved, keepAsTransfer } = last;
                answer({ ids, moved, keepAsTransfer, undo: true }, () => setLast(null));
              }}
              size="sm"
              type="button"
              variant="ghost"
            >
              Undo
            </Button>
          </div>
        ) : null}
        {pairs.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">All done.</p>
        ) : (
          <List className="mt-4 min-w-0" variant="plain">
            <List.Items className="min-w-0 divide-y divide-border" variant="card">
              {pairs.map((pair) => {
                const { from, to } = pair;
                const ids = [from.transactionId, to.transactionId];
                const keepAsTransfer = [from, to]
                  .filter((leg) => leg.markedTransfer)
                  .map((leg) => leg.transactionId);
                const amount = formatExactCurrency(pair.absoluteAmount, from.currencyCode);
                const name = `${amount} from ${from.accountName} to ${to.accountName}`;
                return (
                  <li className="flex flex-col gap-3 p-4" key={ids.join()}>
                    <p className="text-lg font-medium tabular-nums">{amount}</p>
                    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
                      <Leg label="Left" leg={from} />
                      <Leg label="Landed" leg={to} />
                    </dl>
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        aria-label={`Yes, I moved ${name}`}
                        disabled={isPending}
                        onClick={() => say({ ids, amount, keepAsTransfer, moved: true })}
                        type="button"
                      >
                        Yes
                      </Button>
                      <Button
                        aria-label={`No, I didn’t move ${name}`}
                        disabled={isPending}
                        onClick={() => say({ ids, amount, keepAsTransfer, moved: false })}
                        type="button"
                        variant="outline"
                      >
                        No
                      </Button>
                    </div>
                  </li>
                );
              })}
            </List.Items>
          </List>
        )}
        {error ? (
          <p className="mt-3 text-sm text-destructive-text" role="alert">
            {error.message}
          </p>
        ) : null}
      </ActionDialog>
    </>
  );
}
