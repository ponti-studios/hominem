import type { GroupBy } from '@hominem/utils/finance';
import { useState } from 'react';

import { BottomSheet } from '~/components/ui/bottom-sheet';
import { Button } from '~/components/ui/button';
import { Column } from '~/components/ui/layout';
import { ChoiceRow, RowGroup, Segmented } from '~/components/ui/screen-kit';

import { DayRow } from './DayRow';
import { SheetHeader } from './parts';

// An action sheet can't hold an empty value, so "any" stands for no filter.
const ALL = { label: 'All', value: 'all' };

interface Option {
  id: string;
  name: string;
}

interface Dates {
  from: Date;
  to: Date;
}

const toOptions = (options: readonly Option[]) => [
  ALL,
  ...options.map(({ id, name }) => ({ label: name, value: id })),
];

const toFilter = (value: string) => (value === ALL.value ? undefined : value);

export function AnalyticsFilterSheet({
  account,
  accounts,
  dates,
  groupBy,
  onAccountChange,
  onClose,
  onDatesChange,
  onGroupByChange,
  onReset,
  onTagChange,
  tag,
  tags,
  visible,
}: {
  account: string | undefined;
  accounts: readonly Option[];
  dates: Dates;
  groupBy: GroupBy;
  onAccountChange: (account: string | undefined) => void;
  onClose: () => void;
  onDatesChange: (dates: Dates) => void;
  onGroupByChange: (groupBy: GroupBy) => void;
  onReset: () => void;
  onTagChange: (tag: string | undefined) => void;
  tag: string | undefined;
  tags: readonly Option[];
  visible: boolean;
}) {
  const [today] = useState(() => new Date());
  return (
    <BottomSheet onClose={onClose} testID="finance-filter-sheet" visible={visible}>
      <Column gap={14}>
        <SheetHeader title="Filters">
          <Button
            label="Reset"
            onPress={onReset}
            size="sm"
            testID="finance-filter-reset"
            variant="ghost"
          />
        </SheetHeader>
        <Segmented<GroupBy>
          onChange={onGroupByChange}
          options={[
            { key: 'day', label: 'Day', testID: 'finance-group-day' },
            { key: 'week', label: 'Week', testID: 'finance-group-week' },
            { key: 'month', label: 'Month', testID: 'finance-group-month' },
          ]}
          value={groupBy}
        />
        <RowGroup>
          <DayRow
            label="From"
            maximumDate={dates.to}
            onChange={(from) => onDatesChange({ ...dates, from })}
            testID="finance-filter-from"
            value={dates.from}
          />
          <DayRow
            label="To"
            maximumDate={today}
            minimumDate={dates.from}
            onChange={(to) => onDatesChange({ ...dates, to })}
            testID="finance-filter-to"
            value={dates.to}
          />
          <ChoiceRow
            label="Account"
            onChange={(value) => onAccountChange(toFilter(value))}
            options={toOptions(accounts)}
            testID="finance-filter-account"
            value={account ?? ALL.value}
          />
          <ChoiceRow
            label="Tag"
            onChange={(value) => onTagChange(toFilter(value))}
            options={toOptions(tags)}
            testID="finance-filter-tag"
            value={tag ?? ALL.value}
          />
        </RowGroup>
      </Column>
    </BottomSheet>
  );
}
