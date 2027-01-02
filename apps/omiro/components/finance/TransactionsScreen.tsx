import * as Haptics from 'expo-haptics';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, View } from 'react-native';

import { useStyles } from '~/components/theme';
import { Chip } from '~/components/ui/chip';
import { FadeScrollRow } from '~/components/ui/fade-scroll-row';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { Column, Row } from '~/components/ui/layout';
import { showActions } from '~/components/ui/prompts';
import { Badge, GroupRow, HeaderAction, RowGroup } from '~/components/ui/screen-kit';
import { SearchField } from '~/components/ui/search-field';
import { useDebouncedValue } from '~/hooks/use-debounced-value';
import type { FinanceTransaction } from '~/services/finance/finance-schema';
import { useFinanceAccounts } from '~/services/finance/use-finance-accounts';
import {
  useMerchantRules,
  useSelectAllTransactions,
  useTransactionOptions,
  useTransactionPages,
} from '~/services/finance/use-transactions';
import { useTransferPairs } from '~/services/finance/use-transfers';
import {
  FINANCE_CATEGORIES_ROUTE,
  FINANCE_TRANSFERS_ROUTE,
  getFinanceNewTransactionRoute,
  getFinanceTransactionRoute,
} from '~/services/navigation/routes';

import { formatShortDay } from './finance-format';
import {
  appliedFilters,
  filtersFromParams,
  isGroupedByDay,
  toListQuery,
  type TransactionFilters,
} from './transaction-filters';
import { TransactionFilterSheet } from './TransactionFilterSheet';
import { TransactionList } from './TransactionList';
import { categoryLabel, suggestCategory } from './transactions-model';
import { SELECTION_BAR_SPACE, TransactionSelectionBar } from './TransactionSelectionBar';

const TYPING_PAUSE_MS = 250;

export function TransactionsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const [filters, setFilters] = useState(() => filtersFromParams(params));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null);
  const settled = useDebouncedValue(filters, TYPING_PAUSE_MS);
  const query = useMemo(() => toListQuery(settled), [settled]);
  const pages = useTransactionPages(query);
  const accounts = useFinanceAccounts();
  const options = useTransactionOptions();
  const rules = useMerchantRules();
  const transfers = useTransferPairs();
  const selectAll = useSelectAllTransactions();
  const styles = useStyles((theme) => ({
    screen: { flex: 1 },
    filterButton: { backgroundColor: theme.colors.secondary, borderRadius: theme.borderRadii.lg },
  }));

  const categories = options.data?.categories ?? [];
  const tags = options.data?.tags ?? [];
  const openAccounts = (accounts.data ?? []).filter((account) => !account.archived);
  const applied = appliedFilters(filters, accounts.data ?? [], tags);
  const byDay = isGroupedByDay(query);
  const isNarrowed = applied.length > 0 || filters.search.trim() !== '';
  const matching = pages.data?.pages[0]?.filteredCount ?? 0;
  const transferCount = transfers.data?.length ?? 0;

  const loaded = pages.data?.pages.flatMap((page) => page.data) ?? [];
  const loadedTicked = selected ? loaded.filter(({ id }) => selected.has(id)) : [];
  // With rows selected that have not loaded, nothing is known about what they share.
  const ticked = loadedTicked.length === selected?.size ? loadedTicked : [];
  const sharedTagIds = tags
    .filter(({ name }) => ticked.length > 0 && ticked.every((row) => row.tags.includes(name)))
    .map(({ id }) => id);

  const change = (next: Partial<TransactionFilters>) => {
    setFilters((current) => ({ ...current, ...next }));
    // A selection belongs to the list it was made in.
    setSelected(null);
  };
  const toggle = ({ id }: FinanceTransaction) => {
    void Haptics.selectionAsync();
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) {
        next.add(id);
      }
      return next;
    });
  };
  const caption = ({ accountName, categoryName, postedOn }: FinanceTransaction) =>
    [byDay ? '' : formatShortDay(postedOn), categoryLabel(categoryName), accountName]
      .filter(Boolean)
      .join(' · ');

  const header = (
    <Column gap={12} paddingBottom={byDay ? 0 : 14}>
      <Row align="center" gap={8}>
        <SearchField
          label="Search"
          onChange={(search) => change({ search })}
          testID="transactions-search"
          value={filters.search}
        />
        <IconButton
          accessibilityLabel={applied.length > 0 ? `Filters, ${applied.length} on` : 'Filters'}
          onPress={() => setFiltersOpen(true)}
          size="md"
          style={styles.filterButton}
          testID="transactions-filter"
          variant="plain"
        >
          <AppIcon name="slider.horizontal.3" size={20} />
        </IconButton>
      </Row>
      {applied.length > 0 ? (
        <FadeScrollRow>
          {applied.map(({ key, label, remove }) => (
            <Chip
              icon="xmark"
              key={key}
              label={label}
              onPress={() => change(remove)}
              testID={`transactions-applied-${key}`}
              tone="selected"
            />
          ))}
        </FadeScrollRow>
      ) : null}
      {transferCount > 0 && !isNarrowed && !selected ? (
        <RowGroup>
          <GroupRow
            accessibilityLabel={`Transfers, ${transferCount} to check`}
            leading="arrow.left.arrow.right"
            onPress={() => router.push(FINANCE_TRANSFERS_ROUTE)}
            testID="transactions-transfers"
            title="Transfers"
            trailing={<Badge tone="warn">{transferCount}</Badge>}
            trailingIcon="chevron"
          />
        </RowGroup>
      ) : null}
    </Column>
  );

  return (
    <View style={styles.screen} testID="transactions-screen">
      <Stack.Screen
        options={
          selected
            ? {
                title: `${selected.size} selected`,
                headerLeft: () => (
                  <HeaderAction
                    icon="xmark"
                    label="Stop selecting"
                    onPress={() => setSelected(null)}
                    testID="transactions-select-cancel"
                  />
                ),
                headerRight: undefined,
              }
            : {
                title: 'Transactions',
                headerLeft: undefined,
                headerRight: () => (
                  <Row>
                    <HeaderAction
                      icon="ellipsis"
                      label="More"
                      onPress={() =>
                        showActions([
                          { label: 'Select', onPress: () => setSelected(new Set()) },
                          {
                            label: 'Transfers',
                            onPress: () => router.push(FINANCE_TRANSFERS_ROUTE),
                          },
                          {
                            label: 'Categories',
                            onPress: () => router.push(FINANCE_CATEGORIES_ROUTE),
                          },
                        ])
                      }
                      testID="transactions-more"
                    />
                    <HeaderAction
                      label="Add transaction"
                      onPress={() =>
                        router.push(
                          getFinanceNewTransactionRoute(
                            filters.accountIds.length === 1 ? filters.accountIds[0] : undefined,
                          ),
                        )
                      }
                      testID="transactions-add"
                    />
                  </Row>
                ),
              }
        }
      />
      <TransactionList
        byDay={byDay}
        caption={caption}
        emptyTitle={isNarrowed ? 'No matches' : 'No transactions yet'}
        footerSpace={selected ? SELECTION_BAR_SPACE : 0}
        header={header}
        onOpen={selected ? toggle : ({ id }) => router.push(getFinanceTransactionRoute(id))}
        onRefresh={() => transfers.refetch()}
        onSelect={selected ? undefined : toggle}
        pages={pages}
        selected={selected}
        testID="transactions-list"
      />
      {selected ? (
        <TransactionSelectionBar
          accounts={openAccounts}
          categories={categories}
          ids={[...selected]}
          matching={matching}
          onDone={() => setSelected(null)}
          onSelectAll={() =>
            selectAll.mutate(query, {
              onSuccess: (ids) => setSelected(new Set(ids)),
              onError: (error) => Alert.alert('Could not select all', error.message),
            })
          }
          sharedTagIds={sharedTagIds}
          suggestedCategoryId={suggestCategory(ticked, rules.data ?? [], categories)?.id}
          tags={tags}
        />
      ) : null}
      <TransactionFilterSheet
        accounts={accounts.data ?? []}
        categories={categories}
        filters={filters}
        onChange={change}
        onClose={() => setFiltersOpen(false)}
        tags={tags}
        visible={filtersOpen}
      />
    </View>
  );
}
