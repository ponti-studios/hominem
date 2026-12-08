import { ChevronRight } from 'lucide-react';
import { Fragment, useEffect, useState } from 'react';

import {
  AddButton,
  BackLink,
  CategoryGlyph,
  List,
  PageHeader,
  PanelState,
  SectionCard,
} from '~/components/design';
import { listHeadingClass } from '~/components/design/lists';
import { Button } from '~/components/ui/button';
import { CategoryEditor } from '~/modules/finance/components/categories/category-editor';
import { ConfirmDialog } from '~/modules/finance/components/categories/confirm-dialog';
import { categorySheetOptions } from '~/modules/finance/components/transactions/category-options';
import {
  useCategories,
  useChangeCategory,
  type CategoryChange,
} from '~/modules/finance/hooks/use-categories';
import {
  doneMessage,
  duplicateCategories,
  isUncategorized,
  transactionsLabel,
} from '~/modules/finance/lib/categories';

export const meta = () => [{ title: 'Categories' }];

export default function CategoriesPage() {
  const query = useCategories();
  const change = useChangeCategory();
  // The open editor: a category's id, 'new', or closed.
  const [editing, setEditing] = useState<string | null>(null);
  // The duplicate set waiting for a yes, by the id that stays.
  const [combining, setCombining] = useState<string | null>(null);
  const [done, setDone] = useState('');

  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setDone(''), 4000);
    return () => clearTimeout(timer);
  }, [done]);

  const categories = query.data ?? [];
  const byId = new Map(categories.map((category) => [category.id, category]));
  const rows = categorySheetOptions(categories);
  const duplicates = duplicateCategories(categories);
  const editingCategory = editing ? byId.get(editing) : undefined;
  const combine = duplicates.find(({ keep }) => keep.id === combining);
  const moving = combine?.extras.reduce((sum, extra) => sum + extra.transactionCount, 0) ?? 0;

  const open = (id: string | null) => {
    change.reset();
    setEditing(id);
  };
  const close = () => {
    setEditing(null);
    setCombining(null);
  };
  const apply = (next: CategoryChange) => {
    // Read the names now: after a merge or delete they're gone.
    const message = doneMessage(next, new Map(categories.map(({ id, name }) => [id, name])));
    setDone('');
    change.mutate(next, {
      onSuccess: () => {
        close();
        setDone(message);
      },
    });
  };

  return (
    <>
      <PageHeader
        title="Categories"
        inline
        back={<BackLink to="/finance/transactions" label="Back to transactions" />}
        actions={<AddButton label="New category" onClick={() => open('new')} />}
      />

      {duplicates.length > 0 ? (
        <SectionCard className="mb-3">
          <p className={listHeadingClass}>Same name twice</p>
          <List.Items ariaLabel="Duplicate categories">
            {duplicates.map(({ keep, extras }) => (
              <li key={keep.id}>
                <List.Row
                  leading={<CategoryGlyph name={keep.name} />}
                  title={keep.name}
                  subtitle={`${extras.length + 1} copies`}
                  trailing={
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={change.isPending}
                      onClick={() => {
                        change.reset();
                        setCombining(keep.id);
                      }}
                    >
                      Merge
                    </Button>
                  }
                />
              </li>
            ))}
          </List.Items>
        </SectionCard>
      ) : null}

      <SectionCard>
        {query.isLoading ? <PanelState title="Loading categories…" /> : null}
        {query.error ? <PanelState title={query.error.message} /> : null}
        {query.data && rows.length === 0 ? (
          <PanelState title="No categories yet" description="Add one to start sorting spending." />
        ) : null}
        <List.Items ariaLabel="Categories">
          {rows.map((row, index) => {
            const category = byId.get(row.value);
            if (!category) return null;
            const content = (
              <List.Row
                leading={row.leading}
                title={category.name}
                meta={transactionsLabel(category.transactionCount)}
                trailing={
                  isUncategorized(category.name) ? null : (
                    <ChevronRight aria-hidden className="size-4" />
                  )
                }
              />
            );
            return (
              <Fragment key={category.id}>
                {row.group !== rows[index - 1]?.group ? (
                  <li className={listHeadingClass}>{row.group}</li>
                ) : null}
                <li>
                  {isUncategorized(category.name) ? (
                    content
                  ) : (
                    <button
                      type="button"
                      onClick={() => open(category.id)}
                      className="block w-full text-left transition-colors hover:bg-muted"
                    >
                      {content}
                    </button>
                  )}
                </li>
              </Fragment>
            );
          })}
        </List.Items>
      </SectionCard>

      {combine ? (
        <ConfirmDialog
          title={`Combine the ${combine.extras.length + 1} "${combine.keep.name}" categories?`}
          description={
            moving > 0
              ? `They become one, and ${transactionsLabel(moving)} will move into it. This can't be undone.`
              : "The extras have no transactions, so they're simply removed. This can't be undone."
          }
          confirmLabel="Merge"
          busy={change.isPending}
          error={change.error?.message}
          onConfirm={() =>
            apply({
              type: 'merge',
              fromIds: combine.extras.map((extra) => extra.id),
              intoId: combine.keep.id,
            })
          }
          onCancel={() => setCombining(null)}
        />
      ) : null}

      {editing === 'new' || editingCategory ? (
        <CategoryEditor
          key={editing}
          category={editingCategory}
          categories={categories}
          busy={change.isPending}
          error={change.error?.message}
          onChange={apply}
          onClose={() => open(null)}
        />
      ) : null}

      {/* Always on the page so screen readers hear it fill in. Sits above the app's dock. */}
      <div
        role="status"
        className="pointer-events-none fixed inset-x-4 bottom-24 z-40 flex justify-center"
      >
        {done ? (
          <p className="rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background shadow-lg">
            {done}
          </p>
        ) : null}
      </div>
    </>
  );
}
