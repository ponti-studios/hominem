import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

import { AppText } from '~/components/ui/app-text';
import { EmptyState } from '~/components/ui/EmptyState';
import { confirmRemoval, promptAndSave, showActions } from '~/components/ui/prompts';
import {
  AppScreen,
  GroupRow,
  HeaderAction,
  RowGroup,
  ScreenStatus,
} from '~/components/ui/screen-kit';
import type { ManagedCategory } from '~/services/finance/finance-schema';
import { useCategories, useChangeCategory } from '~/services/finance/use-categories';
import { getFinanceTransactionsRoute } from '~/services/navigation/routes';

import { OptionSheet } from './OptionSheet';
import { duplicateCategories, isFixedCategory } from './transactions-model';

const CANNOT_UNDO = 'This can’t be undone.';

const count = (transactions: number) =>
  transactions === 1 ? '1 transaction moves. ' : `${transactions} transactions move. `;

export function CategoriesScreen() {
  const router = useRouter();
  const { data: categories, isError, isRefetching, refetch } = useCategories();
  const change = useChangeCategory();
  // Kept after closing, so the sheet does not change while it slides away.
  const [merging, setMerging] = useState<ManagedCategory | null>(null);
  const [mergeOpen, setMergeOpen] = useState(false);

  const create = () =>
    promptAndSave('New category', 'Add', (name) => change.mutateAsync({ type: 'create', name }));

  const confirmMerge = (extras: readonly ManagedCategory[], into: ManagedCategory) => {
    const moving = extras.reduce((total, extra) => total + extra.transactionCount, 0);
    confirmRemoval(
      `Merge into ${into.name}?`,
      () =>
        change.mutate(
          { type: 'merge', fromIds: extras.map(({ id }) => id), intoId: into.id },
          { onError: (error) => Alert.alert('Could not merge', error.message) },
        ),
      { action: 'Merge', message: `${moving > 0 ? count(moving) : ''}${CANNOT_UNDO}` },
    );
  };

  const showTransactions = ({ name }: ManagedCategory) =>
    router.push(
      getFinanceTransactionsRoute(
        isFixedCategory(name) ? { status: 'uncategorized' } : { category: name },
      ),
    );

  const open = (category: ManagedCategory) => {
    const { id, name, transactionCount } = category;
    if (isFixedCategory(name)) {
      showTransactions(category);
      return;
    }
    showActions(
      [
        ...(transactionCount > 0
          ? [{ label: 'Transactions', onPress: () => showTransactions(category) }]
          : []),
        {
          label: 'Rename',
          onPress: () =>
            promptAndSave(
              'Rename category',
              'Save',
              (next) => change.mutateAsync({ type: 'rename', id, name: next }),
              { value: name },
            ),
        },
        {
          label: 'Merge',
          onPress: () => {
            setMerging(category);
            setMergeOpen(true);
          },
        },
        // A category in use is merged instead, so its transactions always have somewhere to go.
        ...(transactionCount === 0
          ? [
              {
                destructive: true,
                label: 'Delete',
                onPress: () =>
                  confirmRemoval(
                    `Delete ${name}?`,
                    () =>
                      change.mutate(
                        { type: 'delete', id },
                        { onError: (error) => Alert.alert('Could not delete', error.message) },
                      ),
                    { action: 'Delete', message: 'Its budgets are removed too.' },
                  ),
              },
            ]
          : []),
      ],
      name,
    );
  };

  const duplicates = duplicateCategories(categories ?? []);

  return (
    <AppScreen
      onRefresh={() => {
        void refetch();
      }}
      refreshing={isRefetching && !change.isPending}
      testID="categories-screen"
    >
      <Stack.Screen
        options={{
          headerRight: () => (
            <HeaderAction label="New category" onPress={create} testID="categories-add" />
          ),
        }}
      />
      {categories ? null : (
        <ScreenStatus
          error={isError}
          onRetry={() => {
            void refetch();
          }}
          title="Categories unavailable"
        />
      )}
      {categories?.length === 0 ? (
        <EmptyState
          action={{ label: 'New category', onPress: create }}
          icon="folder"
          title="No categories yet"
        />
      ) : null}
      {duplicates.length > 0 ? (
        <RowGroup title="Duplicates">
          {duplicates.map(({ extras, keep }) => (
            <GroupRow
              accessibilityLabel={`Merge duplicates of ${keep.name}`}
              key={keep.id}
              onPress={() => confirmMerge(extras, keep)}
              testID={`category-duplicate-${keep.id}`}
              title={keep.name}
              trailing={
                <AppText tone="primaryText" variant="subhead">
                  Merge
                </AppText>
              }
            />
          ))}
        </RowGroup>
      ) : null}
      <RowGroup testID="categories-list">
        {categories?.map((category) => (
          <GroupRow
            accessibilityLabel={`${category.name}, ${category.transactionCount}`}
            key={category.id}
            onPress={() => open(category)}
            testID={`category-row-${category.id}`}
            title={category.name}
            trailing={
              <AppText tone="mutedForeground" variant="numeric">
                {category.transactionCount}
              </AppText>
            }
          />
        ))}
      </RowGroup>
      <OptionSheet
        onChoose={([id]) => {
          const into = categories?.find((category) => category.id === id);
          if (merging && into) {
            confirmMerge([merging], into);
          }
        }}
        onClose={() => setMergeOpen(false)}
        options={(categories ?? []).filter(({ id }) => id !== merging?.id)}
        selected={[]}
        testID="categories-merge"
        title="Merge into"
        visible={mergeOpen}
      />
    </AppScreen>
  );
}
