import { useState } from 'react';
import { ScrollView } from 'react-native';

import { useStyles } from '~/components/theme';
import { PageSheet } from '~/components/ui/page-sheet';
import { ChoiceRow, DateRow, InputRow, RowGroup } from '~/components/ui/screen-kit';
import type { FinanceOption } from '~/services/finance/finance-schema';

import { dateToDay, dayToDate } from './finance-format';
import { OptionSheet } from './OptionSheet';
import {
  NO_FILTERS,
  SORT_OPTIONS,
  STATUS_OPTIONS,
  TYPE_OPTIONS,
  type TransactionFilters,
} from './transaction-filters';
import { ValueRow } from './ValueRow';

const ANY = { id: '', name: 'All' };

interface TransactionFilterSheetProps {
  accounts: readonly FinanceOption[];
  categories: readonly FinanceOption[];
  filters: TransactionFilters;
  onChange: (change: Partial<TransactionFilters>) => void;
  onClose: () => void;
  tags: readonly FinanceOption[];
  visible: boolean;
}

/** Everything that narrows or orders the list. Each choice applies at once. */
export function TransactionFilterSheet({
  accounts,
  categories,
  filters,
  onChange,
  onClose,
  tags,
  visible,
}: TransactionFilterSheetProps) {
  const [picking, setPicking] = useState<'account' | 'category' | 'tag' | null>(null);
  const styles = useStyles((theme) => ({
    content: { gap: 14, paddingBottom: 40, paddingHorizontal: theme.spacing['2xl'] },
  }));
  const closePicker = () => setPicking(null);
  const picker = (kind: typeof picking, label: string, current: string | undefined) => (
    <ValueRow
      label={label}
      onPress={() => setPicking(kind)}
      testID={`transaction-filter-${label.toLowerCase()}`}
      value={current ?? 'All'}
    />
  );
  const { accountIds, category, from, max, min, sort, status, tag, to, type } = filters;
  const accountName = accounts.find(({ id }) => id === accountIds[0])?.name ?? 'Account';

  return (
    <PageSheet
      action={{
        label: 'Clear',
        onPress: () => onChange({ ...NO_FILTERS, search: filters.search }),
      }}
      onClose={onClose}
      testID="transaction-filters"
      title="Filters"
      visible={visible}
    >
      <ScrollView
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={styles.content}
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
      >
        <RowGroup>
          <ChoiceRow
            label="Sort"
            onChange={(next) => onChange({ sort: next })}
            options={SORT_OPTIONS}
            testID="transaction-filter-sort"
            value={sort}
          />
        </RowGroup>
        <RowGroup>
          <ChoiceRow
            label="Type"
            onChange={(next) => onChange({ type: next })}
            options={TYPE_OPTIONS}
            testID="transaction-filter-type"
            value={type}
          />
          <ChoiceRow
            label="Status"
            onChange={(next) => onChange({ status: next })}
            options={STATUS_OPTIONS}
            testID="transaction-filter-status"
            value={status}
          />
          {picker(
            'account',
            'Account',
            accountIds.length > 1
              ? String(accountIds.length)
              : accountIds.length === 1
                ? accountName
                : undefined,
          )}
          {picker('category', 'Category', category || undefined)}
          {picker(
            'tag',
            'Tag',
            tag ? (tags.find(({ id }) => id === tag)?.name ?? 'Tag') : undefined,
          )}
        </RowGroup>
        <RowGroup>
          <DateRow
            label="From"
            onChange={(next) => onChange({ from: next ? dateToDay(next) : '' })}
            testID="transaction-filter-from"
            value={dayToDate(from)}
          />
          <DateRow
            label="Until"
            onChange={(next) => onChange({ to: next ? dateToDay(next) : '' })}
            testID="transaction-filter-to"
            value={dayToDate(to)}
          />
        </RowGroup>
        <RowGroup>
          <InputRow
            keyboardType="decimal-pad"
            label="Minimum"
            onChangeText={(next) => onChange({ min: next })}
            placeholder="Any"
            testID="transaction-filter-min"
            value={min}
          />
          <InputRow
            keyboardType="decimal-pad"
            label="Maximum"
            onChangeText={(next) => onChange({ max: next })}
            placeholder="Any"
            testID="transaction-filter-max"
            value={max}
          />
        </RowGroup>
      </ScrollView>
      <OptionSheet
        doneLabel="Done"
        onChoose={(ids) => onChange({ accountIds: ids })}
        onClose={closePicker}
        options={accounts}
        selected={accountIds}
        testID="transaction-filter-accounts"
        title="Account"
        visible={picking === 'account'}
      />
      <OptionSheet
        // The API filters by a category's name, so two sharing one are found together.
        onChoose={([name]) => onChange({ category: name ?? '' })}
        onClose={closePicker}
        options={[ANY, ...new Set(categories.map(({ name }) => name))].map((option) =>
          typeof option === 'string' ? { id: option, name: option } : option,
        )}
        selected={[category]}
        testID="transaction-filter-categories"
        title="Category"
        visible={picking === 'category'}
      />
      <OptionSheet
        onChoose={([id]) => onChange({ tag: id ?? '' })}
        onClose={closePicker}
        options={[ANY, ...tags]}
        selected={[tag]}
        testID="transaction-filter-tags"
        title="Tag"
        visible={picking === 'tag'}
      />
    </PageSheet>
  );
}
