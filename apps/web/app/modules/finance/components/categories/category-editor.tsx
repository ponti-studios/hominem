import { listHeadingClass } from '@ponti-studios/ui/data-display';
import { TextInput } from '@ponti-studios/ui/forms';
import { Fragment, useState, type FormEvent } from 'react';

import { Button } from '~/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '~/components/ui/dialog';
import { ConfirmStep } from '~/modules/finance/components/categories/confirm-dialog';
import { categorySheetOptions } from '~/modules/finance/components/transactions/category-options';
import type { CategoryChange, ManagedCategory } from '~/modules/finance/hooks/use-categories';
import { transactionsLabel } from '~/modules/finance/lib/categories';

// One dialog, one screen at a time: edit, pick a merge target, then say yes.
type Step = { at: 'edit' } | { at: 'pick' } | { at: 'merge'; into: string } | { at: 'delete' };
type SheetRow = ReturnType<typeof categorySheetOptions>[number];

function mergeDescription(category: ManagedCategory, into: ManagedCategory) {
  if (category.transactionCount > 0) {
    return `${transactionsLabel(category.transactionCount)} will move to "${into.name}" and "${category.name}" goes away. This can't be undone.`;
  }
  return `"${category.name}" has no transactions, so it's simply removed. This can't be undone.`;
}

function MergePicker({
  category,
  rows,
  onPick,
  onBack,
}: {
  category: ManagedCategory;
  rows: SheetRow[];
  onPick: (id: string) => void;
  onBack: () => void;
}) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>Merge "{category.name}" into</DialogTitle>
      </DialogHeader>
      <div
        role="listbox"
        aria-label="Categories to merge into"
        className="-mx-4 max-h-[50dvh] overflow-y-auto"
      >
        {rows.map((row, index) => (
          <Fragment key={row.value}>
            {row.group !== rows[index - 1]?.group ? (
              <p aria-hidden className={listHeadingClass}>
                {row.group}
              </p>
            ) : null}
            <button
              type="button"
              role="option"
              aria-selected={false}
              onClick={() => onPick(row.value)}
              className="flex min-h-12 w-full items-center gap-2 px-4 py-3 text-left font-medium text-foreground outline-none hover:bg-muted focus-visible:bg-muted"
            >
              {row.leading}
              <span className="min-w-0 flex-1 truncate">{row.label}</span>
            </button>
          </Fragment>
        ))}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onBack}>
          Back
        </Button>
      </DialogFooter>
    </>
  );
}

function MergeConfirm({
  category,
  into,
  busy,
  error,
  onConfirm,
  onCancel,
}: {
  category: ManagedCategory;
  into: ManagedCategory;
  busy: boolean;
  error?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <ConfirmStep
      title={`Merge "${category.name}" into "${into.name}"?`}
      description={mergeDescription(category, into)}
      confirmLabel="Merge"
      cancelLabel="Back"
      busy={busy}
      error={error}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}

function DeleteConfirm({
  category,
  busy,
  error,
  onConfirm,
  onCancel,
}: {
  category: ManagedCategory;
  busy: boolean;
  error?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <ConfirmStep
      title={`Delete "${category.name}"?`}
      description="Its budgets are removed too. This can't be undone."
      confirmLabel="Delete"
      cancelLabel="Back"
      busy={busy}
      error={error}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}

function CategoryEditActions({
  category,
  targets,
  onPick,
  onDelete,
}: {
  category: ManagedCategory;
  targets: ManagedCategory[];
  onPick: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="mr-auto text-sm text-muted-foreground">
        {transactionsLabel(category.transactionCount)}
      </span>
      {targets.length > 0 ? (
        <Button type="button" variant="outline" size="sm" onClick={onPick}>
          Merge into…
        </Button>
      ) : null}
      {category.transactionCount === 0 ? (
        <Button type="button" variant="outline" size="sm" onClick={onDelete}>
          Delete
        </Button>
      ) : null}
    </div>
  );
}

function submitEdit(
  event: FormEvent<HTMLFormElement>,
  unchanged: boolean,
  category: ManagedCategory | undefined,
  name: string,
  onChange: (change: CategoryChange) => void,
) {
  event.preventDefault();
  if (unchanged) return;
  onChange(
    category
      ? { type: 'rename', id: category.id, name: name.trim() }
      : { type: 'create', name: name.trim() },
  );
}

function EditCategoryForm({
  category,
  targets,
  name,
  busy,
  error,
  unchanged,
  onChange,
  onClose,
  onNameChange,
  onPick,
  onDelete,
}: {
  category?: ManagedCategory;
  targets: ManagedCategory[];
  name: string;
  busy: boolean;
  error?: string;
  unchanged: boolean;
  onChange: (change: CategoryChange) => void;
  onClose: () => void;
  onNameChange: (name: string) => void;
  onPick: () => void;
  onDelete: () => void;
}) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>{category ? 'Edit category' : 'New category'}</DialogTitle>
      </DialogHeader>
      <form
        className="grid gap-4"
        onSubmit={(event) => submitEdit(event, unchanged, category, name, onChange)}
      >
        <TextInput
          label="Name"
          name="category-name"
          value={name}
          autoFocus
          onChange={(event) => onNameChange(event.target.value)}
        />
        {category ? (
          <CategoryEditActions
            category={category}
            targets={targets}
            onPick={onPick}
            onDelete={onDelete}
          />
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
    </>
  );
}

function CategoryEditorStep({
  category,
  categories,
  busy,
  error,
  name,
  step,
  onChange,
  onClose,
  onNameChange,
  onStepChange,
}: {
  category?: ManagedCategory;
  categories: readonly ManagedCategory[];
  busy: boolean;
  error?: string;
  name: string;
  step: Step;
  onChange: (change: CategoryChange) => void;
  onClose: () => void;
  onNameChange: (name: string) => void;
  onStepChange: (step: Step) => void;
}) {
  const targets = categories.filter((other) => other.id !== category?.id);
  const into = step.at === 'merge' ? targets.find((target) => target.id === step.into) : undefined;
  const rows = categorySheetOptions(targets);
  const unchanged = !name.trim() || name.trim() === category?.name;

  if (category && step.at === 'pick') {
    return (
      <MergePicker
        category={category}
        rows={rows}
        onPick={(id) => onStepChange({ at: 'merge', into: id })}
        onBack={() => onStepChange({ at: 'edit' })}
      />
    );
  }
  if (category && into) {
    return (
      <MergeConfirm
        category={category}
        into={into}
        busy={busy}
        error={error}
        onConfirm={() => onChange({ type: 'merge', fromIds: [category.id], intoId: into.id })}
        onCancel={() => onStepChange({ at: 'pick' })}
      />
    );
  }
  if (category && step.at === 'delete') {
    return (
      <DeleteConfirm
        category={category}
        busy={busy}
        error={error}
        onConfirm={() => onChange({ type: 'delete', id: category.id })}
        onCancel={() => onStepChange({ at: 'edit' })}
      />
    );
  }
  return (
    <EditCategoryForm
      category={category}
      targets={targets}
      name={name}
      busy={busy}
      error={error}
      unchanged={unchanged}
      onChange={onChange}
      onClose={onClose}
      onNameChange={onNameChange}
      onPick={() => onStepChange({ at: 'pick' })}
      onDelete={() => onStepChange({ at: 'delete' })}
    />
  );
}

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
  const [step, setStep] = useState<Step>({ at: 'edit' });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="rounded-2xl">
        <CategoryEditorStep
          category={category}
          categories={categories}
          busy={busy}
          error={error}
          name={name}
          step={step}
          onChange={onChange}
          onClose={onClose}
          onNameChange={setName}
          onStepChange={setStep}
        />
      </DialogContent>
    </Dialog>
  );
}
