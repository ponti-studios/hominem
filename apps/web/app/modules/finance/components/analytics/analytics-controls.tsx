import { DatePicker, FormSection } from '@ponti-studios/ui/forms';
import { FiltersSheet } from '@ponti-studios/ui/overlays';
import { FilterTabs } from '@ponti-studios/ui/primitives';
import { format } from 'date-fns';
import { useState } from 'react';

import { useFinanceTags } from '~/modules/finance/hooks/use-analytics';
import { useFinanceAccounts } from '~/modules/finance/hooks/use-finance-data';
import { type GroupBy, RANGE_OPTIONS } from '~/modules/finance/lib/ranges';

const GROUP_OPTIONS = [
  { value: 'month', label: 'Month' },
  { value: 'week', label: 'Week' },
  { value: 'day', label: 'Day' },
];

export type RangeValue = (typeof RANGE_OPTIONS)[number]['value'];

type AnalyticsControlsProps = {
  range: RangeValue;
  onRangeChange: (range: RangeValue) => void;
  dateFrom: Date;
  dateTo: Date;
  onDatesChange: (from: Date, to: Date) => void;
  account: string;
  onAccountChange: (account: string) => void;
  tag: string;
  onTagChange: (tag: string) => void;
  groupBy: GroupBy;
  defaultGroupBy: GroupBy;
  /** Passing nothing goes back to the range's default. */
  onGroupByChange: (groupBy?: GroupBy) => void;
};

function parseDay(value: string) {
  const day = new Date(`${value}T00:00:00`);
  return Number.isNaN(day.getTime()) ? null : day;
}

export function AnalyticsControls(props: AnalyticsControlsProps) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const { data: accounts } = useFinanceAccounts();
  const tagsQuery = useFinanceTags();
  const tags = (Array.isArray(tagsQuery.data) ? tagsQuery.data : []).map((tag) =>
    typeof tag === 'string' ? { value: tag, label: tag } : { value: tag.id, label: tag.name },
  );
  const accountOptions = [
    { value: '', label: 'All' },
    ...(accounts?.accounts ?? []).map(({ id, name }) => ({ value: id, label: name })),
  ];
  const tagOptions = [{ value: '', label: 'All' }, ...tags];
  const applied = [
    props.account !== 'all' && accountOptions.find(({ value }) => value === props.account)?.label,
    props.tag && tagOptions.find(({ value }) => value === props.tag)?.label,
    props.groupBy !== props.defaultGroupBy && `By ${props.groupBy}`,
  ];

  return (
    <div className="flex flex-col gap-3">
      <FilterTabs
        ariaLabel="Date range"
        options={RANGE_OPTIONS}
        value={props.range}
        onChange={props.onRangeChange}
      />
      {props.range === 'custom' ? (
        <div className="grid gap-2 sm:max-w-md sm:grid-cols-2">
          <DatePicker
            label="From"
            value={format(props.dateFrom, 'yyyy-MM-dd')}
            onValueChange={(value) => {
              const day = parseDay(value ?? '');
              if (day) props.onDatesChange(day, props.dateTo);
            }}
          />
          <DatePicker
            label="To"
            value={format(props.dateTo, 'yyyy-MM-dd')}
            onValueChange={(value) => {
              const day = parseDay(value ?? '');
              if (day) props.onDatesChange(props.dateFrom, day);
            }}
          />
        </div>
      ) : null}
      <FiltersSheet
        applied={applied}
        className="rounded-xl border border-border bg-card"
        onClear={() => {
          props.onAccountChange('all');
          props.onTagChange('');
          props.onGroupByChange();
        }}
        onOpenChange={setFiltersOpen}
        open={filtersOpen}
      >
        <FormSection.Picker
          label="Account"
          onPick={(value) => props.onAccountChange(value || 'all')}
          options={accountOptions}
          value={props.account === 'all' ? '' : props.account}
        />
        <FormSection.Picker
          label="Tag"
          onPick={props.onTagChange}
          options={tagOptions}
          value={props.tag}
        />
        <FormSection.Picker
          label="Group by"
          onPick={(value) => {
            if (value === 'month' || value === 'week' || value === 'day') {
              props.onGroupByChange(value);
            }
          }}
          options={GROUP_OPTIONS}
          value={props.groupBy}
        />
      </FiltersSheet>
    </div>
  );
}
