import { queryKeys, useApiClient } from '@hominem/rpc/react';
import type { FormSectionOption } from '@ponti-studios/ui/forms';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { Button } from '~/components/ui/button';
import { Dialog, DialogContent } from '~/components/ui/dialog';
import type { FinanceTransactionData } from '~/modules/finance/components/transactions/finance-transaction';
import {
  TransactionDetails,
  type TransactionDraft,
} from '~/modules/finance/components/transactions/transaction-details';

type Props = {
  transaction: FinanceTransactionData;
  open: boolean;
  onClose: () => void;
  accounts: readonly { id: string; name: string }[];
  categories: readonly FormSectionOption[];
};

/**
 * One transaction, editable in place. Each field saves when you leave it, so the dialog stays
 * open. Give it a `key` per transaction: the draft is filled in once, when it mounts.
 */
export function TransactionDialog({ transaction, open, onClose, accounts, categories }: Props) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<TransactionDraft>(() => ({
    merchant: transaction.merchantName ?? '',
    description: transaction.description ?? '',
    amount: String(transaction.amount),
    date: transaction.postedOn.slice(0, 10),
    accountId: transaction.accountId,
    categoryId: transaction.categoryId ?? '',
    notes: transaction.notes ?? '',
  }));

  // Pickers pass the new value straight in, since state set in this same tick isn't in this
  // render yet.
  const save = useMutation({
    mutationFn: async (overrides: Partial<TransactionDraft> = {}) => {
      const next = { ...draft, ...overrides };
      const response = await client.api.finance.transactions.update.$post({
        json: {
          id: transaction.id,
          data: {
            merchantName: next.merchant || null,
            description: next.description || null,
            amount: Number(next.amount),
            date: next.date,
            notes: next.notes || null,
            accountId: next.accountId,
          },
        },
      });
      if (!response.ok) throw new Error('Could not save this transaction.');
      // Only when the category was just picked: comparing against the row as it was when
      // the dialog opened would skip changing it back.
      if (overrides.categoryId) {
        const categorized = await client.api.finance.transactions.batch.$post({
          json: {
            ids: [transaction.id],
            action: { action: 'category', categoryId: overrides.categoryId },
          },
        });
        if (!categorized.ok)
          throw new Error('Transaction saved, but its category could not be changed.');
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.finance.all });
    },
  });
  const unlinkTransfer = useMutation({
    mutationFn: async () => {
      const response = await client.api.finance.transactions.transfer.unlink.$post({
        json: { id: transaction.id },
      });
      if (!response.ok) throw new Error('Could not unlink this transfer.');
      return response.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.finance.all }),
  });

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        aria-label="Transaction details"
        className="flex max-h-[85dvh] w-full flex-col gap-4 overflow-y-auto rounded-2xl border border-border/70 bg-popover/75 p-5 shadow-2xl backdrop-blur-2xl sm:max-w-md"
        // Don't drop the cursor into a field (and pop the phone keyboard) just for looking.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus();
        }}
        // Escape finishes the field you're in (which saves it) before it closes anything.
        onEscapeKeyDown={(event) => {
          if (document.activeElement instanceof HTMLInputElement) {
            event.preventDefault();
            document.activeElement.blur();
          }
        }}
        // Tapping outside closes the dialog; blur first so the open field still saves.
        onPointerDownOutside={() => {
          if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
        }}
      >
        <p role="status" aria-live="polite" className="h-4 text-xs text-muted-foreground">
          {save.isPending ? 'Saving…' : save.isSuccess ? 'Saved' : save.isError ? 'Not saved' : ''}
        </p>
        <TransactionDetails
          currencyCode={transaction.currencyCode}
          draft={draft}
          accounts={accounts.map((account) => ({ value: account.id, label: account.name }))}
          categories={categories}
          onChange={(patch) => setDraft((current) => ({ ...current, ...patch }))}
          onSave={(patch = {}) => save.mutate(patch)}
        />
        {save.error || unlinkTransfer.error ? (
          <p role="alert" className="text-sm text-destructive">
            {(save.error ?? unlinkTransfer.error)?.message}
          </p>
        ) : null}
        {transaction.counterpartId ? (
          <Button
            variant="outline"
            size="sm"
            className="self-start"
            onClick={() => unlinkTransfer.mutate()}
          >
            Unlink transfer
          </Button>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
