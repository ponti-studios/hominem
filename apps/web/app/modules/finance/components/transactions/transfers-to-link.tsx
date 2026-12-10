import { ArrowRight, Check } from 'lucide-react';
import { useState } from 'react';

import { ActionDialog, List, StatusLabel } from '~/components/design';
import { Button } from '~/components/ui/button';
import { useLinkTransferPair, useTransferPairs } from '~/modules/finance/hooks/use-transfer-pairs';
import { formatCurrency } from '~/modules/finance/lib/number.utils';
import { pairDirection, shortDate, unlinkedFirst } from '~/modules/finance/lib/transfers';

/**
 * Money moved between your own accounts shows up twice, once out and once in, and would count as
 * spending and income. Linking the two halves takes it out of both. The button only appears when
 * there is something to link.
 */
export function TransfersToLink() {
  const [open, setOpen] = useState(false);
  const { pairs } = useTransferPairs();
  const { link, isPending, error } = useLinkTransferPair();
  const waiting = pairs.filter((pair) => !pair.linked).length;
  if (waiting === 0 && !open) return null;

  return (
    <>
      <Button onClick={() => setOpen(true)} size="sm" variant="outline">
        Transfers
        <span className="tabular-nums text-muted-foreground">{waiting}</span>
      </Button>
      <ActionDialog onOpenChange={setOpen} open={open} title="Transfers">
        <List className="mt-4 min-w-0" variant="plain">
          <List.Items className="min-w-0" variant="card">
            {unlinkedFirst(pairs).map((pair) => {
              const { from, to } = pairDirection(pair);
              return (
                <li key={`${pair.first.transactionId}-${pair.second.transactionId}`}>
                  <List.Row
                    subtitle={`${formatCurrency(pair.absoluteAmount, pair.first.currencyCode)} · ${shortDate(from.postedOn)}`}
                    title={
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate">{from.accountName}</span>
                        <ArrowRight
                          aria-hidden
                          className="size-3.5 shrink-0 text-muted-foreground"
                        />
                        <span className="truncate">{to.accountName}</span>
                      </span>
                    }
                    trailing={
                      pair.linked ? (
                        <StatusLabel icon={<Check aria-hidden className="size-4" />} tone="ok">
                          Linked
                        </StatusLabel>
                      ) : (
                        <Button
                          className="rounded-full"
                          disabled={isPending}
                          onClick={() =>
                            link([pair.first.transactionId, pair.second.transactionId])
                          }
                          size="sm"
                          variant="outline"
                        >
                          Link
                        </Button>
                      )
                    }
                  />
                </li>
              );
            })}
          </List.Items>
        </List>
        {error ? (
          <p className="mt-3 text-sm text-destructive-text" role="alert">
            {error.message}
          </p>
        ) : null}
      </ActionDialog>
    </>
  );
}
