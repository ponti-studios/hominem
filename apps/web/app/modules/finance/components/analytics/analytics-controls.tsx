import { format } from 'date-fns';

import { FilterTabs, SelectField, TextInput } from '~/components/design';
import { cn } from '~/lib/utils';
import { useFinanceTags } from '~/modules/finance/hooks/use-analytics';
import { useFinanceAccounts } from '~/modules/finance/hooks/use-finance-data';
import { type GroupBy, RANGE_OPTIONS } from '~/modules/finance/lib/ranges';

const GROUP_OPTIONS = [
  { value: 'month', label: 'By month' },
  { value: 'week', label: 'By week' },
  { value: 'day', label: 'By day' },
];

const controlClassName = 'rounded-xl rounded-tl-xl';

export type RangeValue = (typeof RANGE_OPTIONS)[number]['value'];

export const ANALYTICS_FILTERS_ID = 'analytics-filters';

type AnalyticsControlsProps = {
  /** Phones hide the account, tag and grouping selects until asked. Wider screens always show them. */
  filtersOpen: boolean;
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
  onGroupByChange: (groupBy: GroupBy) => void;
};

function parseDay(value: string) {
  const day = new Date(`${value}T00:00:00`);
  return Number.isNaN(day.getTime()) ? null : day;
}

export function AnalyticsControls(props: AnalyticsControlsProps) {
  const { data: accounts } = useFinanceAccounts();
  const tagsQuery = useFinanceTags();
  const tags = (Array.isArray(tagsQuery.data) ? tagsQuery.data : []).map((tag) =>
    typeof tag === 'string' ? { value: tag, label: tag } : { value: tag.id, label: tag.name },
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterTabs
          ariaLabel="Date range"
          options={RANGE_OPTIONS}
          value={props.range}
          onChange={props.onRangeChange}
        />
        <div
          id={ANALYTICS_FILTERS_ID}
          className={cn(
            'w-full grid-cols-2 gap-2 sm:flex sm:w-auto',
            props.filtersOpen ? 'grid' : 'hidden',
          )}
        >
          <SelectField
            label="Account"
            labelHidden
            name="analytics-account"
            className="col-span-2 min-w-0 sm:w-44"
            controlClassName={controlClassName}
            value={props.account}
            onChange={(value) => props.onAccountChange(value || 'all')}
            options={[
              { value: 'all', label: 'All accounts' },
              ...(accounts?.accounts ?? []).map(({ id, name }) => ({ value: id, label: name })),
            ]}
          />
          <SelectField
            label="Tag"
            labelHidden
            name="analytics-tag"
            className="min-w-0 sm:w-36"
            controlClassName={controlClassName}
            value={props.tag || 'all'}
            onChange={(value) => props.onTagChange(value === 'all' ? '' : value)}
            options={[{ value: 'all', label: 'All tags' }, ...tags]}
          />
          <SelectField
            label="Group by"
            labelHidden
            name="analytics-group"
            className="min-w-0 sm:w-32"
            controlClassName={controlClassName}
            value={props.groupBy}
            onChange={(value) => {
              if (value === 'month' || value === 'week' || value === 'day') {
                props.onGroupByChange(value);
              }
            }}
            options={GROUP_OPTIONS}
          />
        </div>
      </div>
      {props.range === 'custom' ? (
        <div className="grid grid-cols-2 gap-2 sm:max-w-sm">
          <TextInput
            label="From"
            name="analytics-from"
            type="date"
            value={format(props.dateFrom, 'yyyy-MM-dd')}
            onChange={(event) => {
              const day = parseDay(event.target.value);
              if (day) props.onDatesChange(day, props.dateTo);
            }}
          />
          <TextInput
            label="To"
            name="analytics-to"
            type="date"
            value={format(props.dateTo, 'yyyy-MM-dd')}
            onChange={(event) => {
              const day = parseDay(event.target.value);
              if (day) props.onDatesChange(props.dateFrom, day);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
