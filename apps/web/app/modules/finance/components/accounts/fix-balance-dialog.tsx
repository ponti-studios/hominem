import { ResultPanel } from '@ponti-studios/ui/feedback';
import { AmountField } from '@ponti-studios/ui/forms';
import { ActionDialog } from '@ponti-studios/ui/overlays';
import { useEffect, useState } from 'react';
import { useFetcher } from 'react-router';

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
  onFixed: () => void;
};

function signed(gap: number, currency: string) {
  return `${gap > 0 ? '+' : '−'}${formatExactCurrency(Math.abs(gap), currency)}`;
}

function GapResult({ gap, currency }: { gap: number; currency: string }) {
  if (gap === 0) {
    return <ResultPanel.Value tone="ok">Matches</ResultPanel.Value>;
  }
  return (
    <>
      <ResultPanel.Value tone="warning">{signed(gap, currency)}</ResultPanel.Value>
      <ResultPanel.Label>gap</ResultPanel.Label>
    </>
  );
}

function GapPreview({
  edited,
  gap,
  currency,
}: {
  edited: boolean;
  gap: number | null;
  currency: string;
}) {
  if (!edited) return null;
  return (
    <ResultPanel className="mt-4">
      {gap === null ? null : <GapResult gap={gap} currency={currency} />}
    </ResultPanel>
  );
}

function FixBalanceError({ data }: { data: { ok: boolean; error?: string } | undefined }) {
  if (!data || data.ok) return null;
  return (
    <p className="mt-3 text-sm text-destructive-text" role="alert">
      {data.error}
    </p>
  );
}

/**
 * Type what the bank says, see how far off the ledger is, press Fix balance. Posting is one dated
 * adjustment that closes the gap, so nothing already recorded changes.
 */
export function FixBalanceDialog({ account, ledger, open, onOpenChange, onFixed }: Props) {
  const fetcher = useFetcher<{ ok: boolean; error?: string }>();
  const debt = isDebtAccount(account.accountType);
  // Starts on what Hominem holds, so fixing is a nudge, not a retype.
  const start = balanceAsBankShows(ledger, debt).toFixed(2);
  const [bank, setBank] = useState(start);
  const edited = bank !== start;
  const gap = gapToBank(bank, ledger, debt);
  const target = targetBalance(bank, debt);
  const matched = gap === 0;
  const pending = fetcher.state !== 'idle';
  const done = fetcher.data?.ok === true;

  useEffect(() => {
    if (!done) return;
    onFixed();
    onOpenChange(false);
  }, [done, onFixed, onOpenChange]);

  const submit = () => {
    if (matched) return onOpenChange(false);
    if (target === null) return;
    fetcher.submit(
      { intent: 'fix-balance', accountId: account.id, balance: String(target) },
      { method: 'post' },
    );
  };

  return (
    <ActionDialog onOpenChange={onOpenChange} open={open} title={account.name}>
      <AmountField
        // A card can be in credit after a refund or an overpayment, so debts go negative too.
        allowNegative
        ariaLabel={debt ? 'Amount you owe' : 'Bank balance'}
        autoFocus
        selectOnFocus
        caption={debt ? (bank.startsWith('-') ? 'in credit' : 'amount owed') : 'bank balance'}
        className="pt-4 pb-1"
        decimals={2}
        onChange={setBank}
        symbol={currencySymbol(account.currencyCode)}
        value={bank}
      />

      <GapPreview edited={edited} gap={gap} currency={account.currencyCode} />

      <Button
        className="mt-4 h-11 w-full rounded-xl text-[15px]"
        disabled={!edited || target === null || pending}
        onClick={submit}
        type="button"
      >
        {edited && matched ? 'Done' : pending ? 'Fixing…' : 'Fix balance'}
      </Button>
      <FixBalanceError data={fetcher.data} />
    </ActionDialog>
  );
}
