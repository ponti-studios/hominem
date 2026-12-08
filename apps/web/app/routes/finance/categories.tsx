import { ChevronRight } from 'lucide-react';
import { Fragment, useState } from 'react';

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
import { categorySheetOptions } from '~/modules/finance/components/transactions/category-options';
import {
  useCategories,
  useChangeCategory,
  type CategoryChange,
} from '~/modules/finance/hooks/use-categories';
import {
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

  const categories = query.data ?? [];
  const byId = new Map(categories.map((category) => [category.id, category]));
  const rows = categorySheetOptions(categories);
  const duplicates = duplicateCategories(categories);
  const editingCategory = editing ? byId.get(editing) : undefined;

  const open = (id: string | null) => {
    change.reset();
    setEditing(id);
  };
  const apply = (next: CategoryChange) =>
    change.mutate(next, { onSuccess: () => setEditing(null) });

  return (
    <>
      <PageHeader
        title="Categories"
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
                      onClick={() =>
                        confirm(
                          `Combine the ${extras.length + 1} "${keep.name}" categories into one? This can't be undone.`,
                        ) &&
                        apply({
                          type: 'merge',
                          fromIds: extras.map((extra) => extra.id),
                          intoId: keep.id,
                        })
                      }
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

      {change.error && editing === null ? (
        <p role="alert" className="mb-3 text-sm text-destructive">
          {change.error.message}
        </p>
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
    </>
  );
}
