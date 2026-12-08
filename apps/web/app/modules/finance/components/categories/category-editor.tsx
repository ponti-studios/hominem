import { useState } from 'react';

import { OptionSheet, TextInput } from '~/components/design';
import { Button } from '~/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '~/components/ui/dialog';
import { ConfirmDialog } from '~/modules/finance/components/categories/confirm-dialog';
import { categorySheetOptions } from '~/modules/finance/components/transactions/category-options';
import type { CategoryChange, ManagedCategory } from '~/modules/finance/hooks/use-categories';
import { transactionsLabel } from '~/modules/finance/lib/categories';

/** Add a category, or rename, merge and delete one that exists. */
export function CategoryEditor({
  category,
  categories,
  busy,
  error,
  onChange,
  onClose,
}: {
  /** Absent when adding a new one. */
  category?: ManagedCategory;
  categories: readonly ManagedCategory[];
  busy: boolean;
  error?: string;
  onChange: (change: CategoryChange) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(category?.name ?? '');
  const [merging, setMerging] = useState(false);
  // A merge or delete waiting for a yes.
  const [pending, setPending] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    change: CategoryChange;
  } | null>(null);
  const targets = categories.filter((other) => other.id !== category?.id);
  const unchanged = !name.trim() || name.trim() === category?.name;

  return (
    <>
      {/* One dialog at a time. Left open under the picker, this one reads a tap on a choice as a
          tap outside and closes everything. */}
      <Dialog open={!merging && !pending} onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="rounded-2xl">
          <DialogHeader>
            <DialogTitle>{category ? 'Edit category' : 'New category'}</DialogTitle>
          </DialogHeader>
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (unchanged) return;
              onChange(
                category
                  ? { type: 'rename', id: category.id, name: name.trim() }
                  : { type: 'create', name: name.trim() },
              );
            }}
          >
            <TextInput
              label="Name"
              name="category-name"
              value={name}
              maxLength={60}
              autoFocus
              onChange={(event) => setName(event.target.value)}
            />
            {category ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="mr-auto text-sm text-muted-foreground">
                  {transactionsLabel(category.transactionCount)}
                </span>
                {targets.length > 0 ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setMerging(true)}
                  >
                    Merge into…
                  </Button>
                ) : null}
                {category.transactionCount === 0 ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      setPending({
                        title: `Delete "${category.name}"?`,
                        description: "Its budgets are removed too. This can't be undone.",
                        confirmLabel: 'Delete',
                        change: { type: 'delete', id: category.id },
                      })
                    }
                  >
                    Delete
                  </Button>
                ) : null}
              </div>
            ) : null}
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy || unchanged}>
                {category ? 'Save' : 'Add'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {category ? (
        <OptionSheet
          open={merging}
          onOpenChange={setMerging}
          title={`Merge ${category.name} into`}
          options={categorySheetOptions(targets)}
          onChoose={(intoId) => {
            const into = targets.find((target) => target.id === intoId);
            if (!into) return;
            setPending({
              title: `Merge "${category.name}" into "${into.name}"?`,
              description: `${transactionsLabel(category.transactionCount)} will move to "${into.name}" and "${category.name}" goes away. This can't be undone.`,
              confirmLabel: 'Merge',
              change: { type: 'merge', fromIds: [category.id], intoId },
            });
          }}
        />
      ) : null}
      {pending ? (
        <ConfirmDialog
          title={pending.title}
          description={pending.description}
          confirmLabel={pending.confirmLabel}
          busy={busy}
          error={error}
          onConfirm={() => onChange(pending.change)}
          onCancel={() => setPending(null)}
        />
      ) : null}
    </>
  );
}
