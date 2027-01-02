import type { TransactionBatchAction } from '@hominem/rpc/finance';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionTile } from '~/components/places/ActionTile';
import { useStyles } from '~/components/theme';
import { confirmRemoval, errorMessage, promptAndSave, showActions } from '~/components/ui/prompts';
import { Surface } from '~/components/ui/surface';
import type { FinanceOption } from '~/services/finance/finance-schema';
import { useBatchTransactions } from '~/services/finance/use-transactions';
import { useLinkTransfer } from '~/services/finance/use-transfers';

import { OptionSheet } from './OptionSheet';

export const SELECTION_BAR_SPACE = 110;

interface TransactionSelectionBarProps {
  accounts: readonly FinanceOption[];
  categories: readonly FinanceOption[];
  ids: string[];
  /** How many transactions match the filters, selected or not. */
  matching: number;
  onDone: () => void;
  onSelectAll: () => void;
  suggestedCategoryId?: string;
  /** The tags every selected row already has. */
  sharedTagIds: string[];
  tags: readonly FinanceOption[];
}

/** What can be done to the ticked transactions. */
export function TransactionSelectionBar({
  accounts,
  categories,
  ids,
  matching,
  onDone,
  onSelectAll,
  sharedTagIds,
  suggestedCategoryId,
  tags,
}: TransactionSelectionBarProps) {
  const { bottom } = useSafeAreaInsets();
  const batch = useBatchTransactions();
  const link = useLinkTransfer();
  const [picking, setPicking] = useState<'category' | 'tags' | 'account' | null>(null);
  const styles = useStyles(() => ({
    bar: {
      bottom: bottom + 8,
      left: 12,
      position: 'absolute',
      right: 12,
    },
  }));
  const disabled = ids.length === 0 || batch.isPending || link.isPending;
  const noun = ids.length === 1 ? 'transaction' : `${ids.length} transactions`;
  const closePicker = () => setPicking(null);
  const finish = () => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onDone();
  };
  const onError = (error: Error) => Alert.alert('Could not save', error.message);
  const apply = (action: TransactionBatchAction) =>
    batch.mutate({ action, ids }, { onSuccess: finish, onError });
  const applyText = (title: string, toAction: (value: string) => TransactionBatchAction) =>
    promptAndSave(title, 'Save', async (value) => {
      await batch.mutateAsync({ action: toAction(value), ids });
      finish();
    });

  const openMore = () =>
    showActions([
      ...(ids.length < matching ? [{ label: `Select all ${matching}`, onPress: onSelectAll }] : []),
      ...(ids.length === 2
        ? [
            {
              label: 'Link transfer',
              onPress: () =>
                link.mutate(ids, {
                  onSuccess: finish,
                  onError: (error) => Alert.alert('Could not link these', errorMessage(error)),
                }),
            },
          ]
        : []),
      {
        label: 'Merchant',
        onPress: () => applyText('Merchant', (value) => ({ action: 'merchant', value })),
      },
      { label: 'Note', onPress: () => applyText('Note', (value) => ({ action: 'notes', value })) },
      { label: 'Move', onPress: () => setPicking('account') },
      { label: 'Exclude', onPress: () => apply({ action: 'exclude' }) },
      { label: 'Include', onPress: () => apply({ action: 'restore' }) },
    ]);

  return (
    <>
      <Surface gap={8} padding={8} radius="2xl" row style={styles.bar} testID="selection-bar">
        <ActionTile
          disabled={disabled}
          icon="folder"
          label="Category"
          onPress={() => setPicking('category')}
          testID="selection-category"
        />
        <ActionTile
          disabled={disabled}
          icon="tag"
          label="Tags"
          onPress={() => setPicking('tags')}
          testID="selection-tags"
        />
        <ActionTile
          disabled={batch.isPending || link.isPending}
          icon="ellipsis"
          label="More"
          onPress={openMore}
          testID="selection-more"
        />
        <ActionTile
          disabled={disabled}
          icon="trash"
          label="Delete"
          onPress={() =>
            confirmRemoval(`Delete ${noun}?`, () => apply({ action: 'delete' }), {
              action: 'Delete',
            })
          }
          testID="selection-delete"
        />
      </Surface>
      <OptionSheet
        onChoose={([categoryId]) => {
          if (categoryId) {
            apply({ action: 'category', categoryId });
          }
        }}
        onClose={closePicker}
        options={categories}
        selected={[]}
        suggestedId={suggestedCategoryId}
        testID="selection-categories"
        title="Category"
        visible={picking === 'category'}
      />
      <OptionSheet
        doneLabel="Replace"
        onChoose={(tagIds) => apply({ action: 'tags', tagIds })}
        onClose={closePicker}
        options={tags}
        selected={sharedTagIds}
        testID="selection-tag-list"
        title="Tags"
        visible={picking === 'tags'}
      />
      <OptionSheet
        onChoose={([accountId]) => {
          if (accountId) {
            apply({ action: 'move', accountId });
          }
        }}
        onClose={closePicker}
        options={accounts}
        selected={[]}
        testID="selection-accounts"
        title="Move to"
        visible={picking === 'account'}
      />
    </>
  );
}
