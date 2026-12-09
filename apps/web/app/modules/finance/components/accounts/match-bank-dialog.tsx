import { ArrowRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useFetcher } from 'react-router';

import { ActionDialog, AmountField, DeltaChip, ResultPanel } from '~/components/design';
import { Button } from '~/components/ui/button';
import {
  balanceAsBankShows,
  gapToBank,
  isDebtAccount,
  targetBalance,
} from '~/modules/finance/lib/match';
import { currencySymbol, formatExactCurrency } from '~/modules/finance/lib/number.utils';

type Props = {
  account: { id: string; name: string; accountType: string; currencyCode: string };
  /** The ledger's balance for this account: the plain sum of its transactions. */
  ledger: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onMatched: () => void;
};

function signed(gap: number, currency: string) {
  return `${gap > 0 ? '+' : '−'}${formatExactCurrency(Math.abs(gap), currency)}`;
}

/**
 * Type what the bank says, see how far off the ledger is, press Match. Posting is one dated
 * adjustment that closes the gap, so nothing already recorded changes.
 */
export function MatchBankDialog({ account, ledger, open, onOpenChange, onMatched }: Props) {
  const fetcher = useFetcher<{ ok: boolean; error?: string }>();
  const [bank, setBank] = useState('');
  const debt = isDebtAccount(account.accountType);
  const gap = gapToBank(bank, ledger, debt);
  const target = targetBalance(bank, debt);
  const matched = gap === 0;
  const pending = fetcher.state !== 'idle';
  const done = fetcher.data?.ok === true;

  useEffect(() => {
    if (!done) return;
    onMatched();
    onOpenChange(false);
  }, [done, onMatched, onOpenChange]);

  const submit = () => {
    if (matched) return onOpenChange(false);
    if (target === null) return;
    fetcher.submit(
      { intent: 'match', accountId: account.id, balance: String(target) },
      { method: 'post' },
    );
  };

  return (
    <ActionDialog onOpenChange={onOpenChange} open={open} title={account.name}>
      <AmountField
        allowNegative={!debt}
        ariaLabel={debt ? 'Amount you owe' : 'Bank balance'}
        autoFocus
        caption={debt ? 'you owe' : 'your bank says'}
        className="pt-4 pb-1"
        decimals={2}
        onChange={setBank}
        symbol={currencySymbol(account.currencyCode)}
        value={bank}
      />

      <ResultPanel className="mt-4" tone={gap === null || matched ? 'ok' : 'warning'}>
        <span className="text-[13px] text-muted-foreground">Hominem</span>
        <span className="text-[15px] font-medium tabular-nums">
          {formatExactCurrency(balanceAsBankShows(ledger, debt), account.currencyCode)}
        </span>
        {gap !== null ? (
          <>
            <ArrowRight aria-hidden className="size-4 text-muted-foreground" />
            <DeltaChip tone={matched ? 'ok' : 'warning'}>
              {matched ? 'Matches' : signed(gap, account.currencyCode)}
            </DeltaChip>
          </>
        ) : null}
      </ResultPanel>

      <Button
        className="mt-4 h-11 w-full rounded-xl text-[15px]"
        disabled={target === null || pending}
        onClick={submit}
        type="button"
      >
        {matched ? 'Done' : pending ? 'Matching…' : 'Match'}
      </Button>
      {fetcher.data && !fetcher.data.ok ? (
        <p className="mt-3 text-sm text-destructive-text" role="alert">
          {fetcher.data.error}
        </p>
      ) : null}
    </ActionDialog>
  );
}
