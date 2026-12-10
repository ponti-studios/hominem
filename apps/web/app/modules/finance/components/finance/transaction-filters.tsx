import { FilterChip, SortControls } from '@ponti-studios/ui/data-display';
import { parseDateInput } from '@ponti-studios/ui/forms';
import { type SortOption } from '@ponti-studios/ui/hooks';
import type { SortField } from '@ponti-studios/ui/hooks';
import { Button } from '@ponti-studios/ui/primitives';
import { format } from 'date-fns';
import { RefreshCcw } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';

import { FiltersSheet, FormSection, List } from '~/components/design';
import { SearchInput } from '~/components/design/search-input';
import type { FilterArgs, useFinanceAccounts } from '~/modules/finance/hooks/use-finance-data';
import { useSelectedAccount } from '~/modules/finance/hooks/use-selected-account';

const sortableFields: SortField[] = ['amount', 'date', 'description', 'category'];

interface TransactionFiltersProps {
  id?: string;
  accountsMap: ReturnType<typeof useFinanceAccounts>['accountsMap'];
  /** Pins the list to one account: no account picker, no account chips, no shared selection. */
  accountLocked?: boolean;
  filters: FilterArgs;
  onFiltersChange: (filters: FilterArgs) => void;
  searchValue: string;
  onSearchChange: (value: string) => void;
  sortOptions: SortOption[];
  isDefaultSort?: boolean;
  addSortOption: (option: SortOption) => void;
  updateSortOption: (index: number, option: SortOption) => void;
  removeSortOption: (index: number) => void;
  onRefresh: () => void;
  loading?: boolean;
}

export function TransactionFilters({
  id,
  accountsMap,
  accountLocked = false,
  filters,
  onFiltersChange,
  searchValue,
  onSearchChange,
  sortOptions,
  isDefaultSort = false,
  addSortOption,
  updateSortOption,
  removeSortOption,
  onRefresh,
  loading = false,
}: TransactionFiltersProps) {
  const { selectedAccounts: sharedAccounts, setSelectedAccounts } = useSelectedAccount();
  const selectedAccounts = accountLocked ? [] : sharedAccounts;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [isSortControlsOpen, setIsSortControlsOpen] = useState(false);
  const [focusedSortIndex, setFocusedSortIndex] = useState<number | null>(null);

  const accountOptions = useMemo(
    () => Array.from(accountsMap, ([value, account]) => ({ value, label: account.name })),
    [accountsMap],
  );

  const appliedFilters = [
    ...accountOptions
      .filter((option) => selectedAccounts.includes(option.value))
      .map((option) => option.label),
    filters.dateFrom && `From ${format(filters.dateFrom, 'MMM d')}`,
    filters.dateTo && `Until ${format(filters.dateTo, 'MMM d')}`,
  ];

  const clearFilters = () => {
    onFiltersChange({ ...filters, dateFrom: undefined, dateTo: undefined });
    if (!accountLocked) setSelectedAccounts([]);
  };

  const handleSortControlsOpenChange = useCallback((open: boolean) => {
    setIsSortControlsOpen(open);
    if (!open) {
      setFocusedSortIndex(null);
    }
  }, []);

  const handleSortChipClick = useCallback((index: number) => {
    setFocusedSortIndex(index);
    setIsSortControlsOpen(true);
  }, []);

  return (
    <List.Search id={id} className="scroll-mt-20">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SearchInput
          value={searchValue}
          onChange={onSearchChange}
          onClear={() => onSearchChange('')}
          placeholder="Search transactions..."
          ariaLabel="Search transactions"
          className="sm:min-w-0 sm:flex-1"
        />

        <div className="flex shrink-0 flex-wrap gap-2">
          <SortControls
            sortableFields={sortableFields}
            sortOptions={sortOptions || []}
            addSortOption={addSortOption}
            updateSortOption={updateSortOption}
            removeSortOption={removeSortOption}
            open={isSortControlsOpen}
            onOpenChange={handleSortControlsOpenChange}
            focusedSortIndex={focusedSortIndex}
          />

          <Button variant="outline" size="sm" onClick={onRefresh} disabled={loading}>
            <RefreshCcw className="size-4" aria-hidden />
            Refresh
          </Button>
        </div>
      </div>

      <FiltersSheet
        applied={appliedFilters}
        className="rounded-xl border border-border"
        onClear={clearFilters}
        onOpenChange={setFiltersOpen}
        open={filtersOpen}
      >
        {accountLocked ? null : (
          <FormSection.MultiPicker
            label="Account"
            onChange={setSelectedAccounts}
            options={accountOptions}
            values={selectedAccounts}
          />
        )}
        <FormSection.Date
          label="From date"
          onValueChange={(value) =>
            onFiltersChange({ ...filters, dateFrom: parseDateInput(value) })
          }
          value={filters.dateFrom}
        />
        <FormSection.Date
          label="To date"
          onValueChange={(value) => onFiltersChange({ ...filters, dateTo: parseDateInput(value) })}
          value={filters.dateTo}
        />
      </FiltersSheet>

      {!isDefaultSort && sortOptions.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          {sortOptions.map((sort, index) => (
            <FilterChip
              key={`${sort.field}-${sort.direction}`}
              label={`${sort.field} (${sort.direction})`}
              onRemove={() => removeSortOption(index)}
              onClick={() => handleSortChipClick(index)}
              variant="sort"
              direction={sort.direction}
            />
          ))}
        </div>
      ) : null}
    </List.Search>
  );
}
