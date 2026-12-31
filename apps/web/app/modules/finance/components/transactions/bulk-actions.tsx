import { queryKeys, useApiClient } from '@hominem/rpc/react';
import { SelectField, TextAreaInput, TextInput } from '@ponti-studios/ui/forms';
import { SelectionBar } from '@ponti-studios/ui/layout';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, Ellipsis } from 'lucide-react';
import { useState } from 'react';

import { Button } from '~/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '~/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu';
import {
  SelectionActions,
  selectionIconButtonClass,
  type CategoryChip,
} from '~/modules/finance/components/transactions/selection-actions';
import type { TransactionListQuery } from '~/modules/finance/hooks/use-transaction-filters';

export type BatchAction =
  | { action: 'category'; categoryId: string }
  | { action: 'tags'; tagIds: string[] }
  | { action: 'merchant' | 'notes'; value: string | null }
  | { action: 'exclude' | 'restore' | 'delete' }
  | { action: 'move'; accountId: string };

const DIALOG_TITLES = {
  merchant: 'Change merchant',
  notes: 'Edit notes',
  tags: 'Edit tags',
  move: 'Move to account',
};

type Props = {
  selected: string[];
  onSelectedChange: (ids: string[]) => void;
  /** The filters in force, so "Select all" gets every match and not just this page. */
  query: TransactionListQuery;
  /** How many transactions match those filters. */
  matching: number;
  chips: CategoryChip[];
  onBatch: (action: BatchAction) => void;
  onMoreCategories: () => void;
  busy: boolean;
  /** Closes the open dialog once a change lands. */
  dialog: keyof typeof DIALOG_TITLES | null;
  onDialogChange: (dialog: keyof typeof DIALOG_TITLES | null) => void;
  accounts: readonly { id: string; name: string }[];
  tags: readonly { id: string; name: string }[];
};

/** The bar that appears once rows are ticked, and the dialogs behind its menu. */
export function BulkActions({
  selected,
  onSelectedChange,
  query,
  matching,
  chips,
  onBatch,
  onMoreCategories,
  busy,
  dialog,
  onDialogChange,
  accounts,
  tags,
}: Props) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const [value, setValue] = useState('');
  const [selectAllError, setSelectAllError] = useState('');
  const linkTransfers = useMutation({
    mutationFn: async (ids: string[]) => {
      const response = await client.api.finance.transactions.transfer.pair.$post({ json: { ids } });
      if (!response.ok) throw new Error('Could not link these transactions as a transfer.');
      return response.json();
    },
    onSuccess: () => {
      onSelectedChange([]);
      void queryClient.invalidateQueries({ queryKey: queryKeys.finance.all });
    },
  });

  const selectAllResults = async () => {
    setSelectAllError('');
    const ids: string[] = [];
    let cursor: string | undefined;
    try {
      do {
        const response = await client.api.finance.transactions.list.$get({
          query: { ...query, limit: '50', ...(cursor ? { cursor } : {}) },
        });
        if (!response.ok) throw new Error('Could not select all matching transactions.');
        const page = await response.json();
        ids.push(...page.data.map(({ id }) => id));
        if (ids.length > 5000) throw new Error('Select fewer than 5,000 transactions at once.');
        cursor = page.nextCursor ?? undefined;
      } while (cursor);
      onSelectedChange(ids);
    } catch (error) {
      setSelectAllError(error instanceof Error ? error.message : 'Could not select all results.');
    }
  };

  const openDialog = (next: keyof typeof DIALOG_TITLES) => {
    setValue('');
    onDialogChange(next);
  };

  const apply = () => {
    if (dialog === 'tags') onBatch({ action: 'tags', tagIds: [value] });
    else if (dialog === 'move') onBatch({ action: 'move', accountId: value });
    else if (dialog) onBatch({ action: dialog, value: value || null });
  };

  return (
    <>
      <SelectionBar open={selected.length > 0} label="Selected transactions">
        <SelectionActions
          count={selected.length}
          onClear={() => onSelectedChange([])}
          chips={chips}
          onPickCategory={(categoryId) => onBatch({ action: 'category', categoryId })}
          onMoreCategories={onMoreCategories}
          busy={busy}
          menu={
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="More actions"
                  className={selectionIconButtonClass}
                >
                  <Ellipsis aria-hidden className="size-5" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>Selected transactions</DropdownMenuLabel>
                {selected.length < matching && (
                  <>
                    <DropdownMenuItem onSelect={selectAllResults}>
                      Select all {matching}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                  </>
                )}
                <DropdownMenuItem onSelect={() => openDialog('tags')}>Edit tags…</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => openDialog('merchant')}>
                  Change merchant…
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => openDialog('notes')}>
                  Edit notes…
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => openDialog('move')}>
                  Move to account…
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => onBatch({ action: 'exclude' })}>
                  Exclude
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onBatch({ action: 'restore' })}>
                  Restore
                </DropdownMenuItem>
                {selected.length === 2 && (
                  <DropdownMenuItem onSelect={() => linkTransfers.mutate(selected)}>
                    <ArrowLeftRight aria-hidden /> Link transfer
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() =>
                    window.confirm(
                      `Delete ${selected.length} transactions? This cannot be undone.`,
                    ) && onBatch({ action: 'delete' })
                  }
                >
                  Delete transactions…
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          }
        />
      </SelectionBar>

      {selectAllError || linkTransfers.error ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {selectAllError || linkTransfers.error?.message}
        </p>
      ) : null}

      <Dialog open={dialog !== null} onOpenChange={(open) => !open && onDialogChange(null)}>
        <DialogContent className="rounded-sm">
          <DialogHeader>
            <DialogTitle>{dialog ? DIALOG_TITLES[dialog] : null}</DialogTitle>
          </DialogHeader>
          {dialog === 'tags' ? (
            <SelectField
              label="Tag"
              name="bulk-tags"
              value={value}
              onChange={setValue}
              placeholder="Choose a tag"
              options={tags.map(({ id, name }) => ({ value: id, label: name }))}
            />
          ) : dialog === 'move' ? (
            <SelectField
              label="Account"
              name="bulk-account"
              value={value}
              onChange={setValue}
              placeholder="Choose an account"
              options={accounts.map(({ id, name }) => ({ value: id, label: name }))}
            />
          ) : dialog === 'notes' ? (
            <TextAreaInput
              label="Notes"
              name="bulk-notes"
              rows={3}
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          ) : (
            <TextInput
              label="Merchant name"
              name="bulk-merchant"
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => onDialogChange(null)}>
              Cancel
            </Button>
            <Button disabled={(dialog === 'tags' || dialog === 'move') && !value} onClick={apply}>
              Apply to {selected.length}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
