import { humanizeIdentifier } from '@hominem/utils/text';
import { FormSection } from '@ponti-studios/ui/forms';
import { PaginationControls } from '@ponti-studios/ui/navigation';
import { FiltersSheet } from '@ponti-studios/ui/overlays';
import { Button } from '@ponti-studios/ui/primitives';
import { ArrowDownIcon, ArrowUpIcon } from 'lucide-react';
import { useState } from 'react';

import { ExpandableSearch } from '~/modules/career/components/career/ExpandableSearch';

import type { ApplicationsFiltersProps } from './types';

export function ApplicationsFilters({
  statusOptions,
  searchValue,
  onSearchChange,
  selectedStatus,
  onStatusChange,
  sort,
  onSortChange,
  pagination,
}: ApplicationsFiltersProps) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const selectedStatusLabel = humanizeIdentifier(selectedStatus);

  return (
    <section aria-label="Search applications" className="border-border border-b pb-3">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <ExpandableSearch
          id="application-search"
          value={searchValue}
          onChange={onSearchChange}
          placeholder="Search by position or company..."
          ariaLabel="Search applications"
        />

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onSortChange}
          className="border border-border bg-card"
        >
          <span key={sort} className="animate-sort-direction" aria-hidden>
            {sort === 'desc' ? <ArrowDownIcon /> : <ArrowUpIcon />}
          </span>
          <span key={`sort-label-${sort}`} className="animate-sort-label">
            {sort === 'desc' ? 'Newest first' : 'Oldest first'}
          </span>
        </Button>

        {pagination.totalPages > 1 ? (
          <div className="*:h-8">
            <PaginationControls
              currentPage={pagination.currentPage}
              totalPages={pagination.totalPages}
              onPageChange={pagination.onPageChange}
            />
          </div>
        ) : null}
      </div>

      <FiltersSheet
        applied={[selectedStatus && selectedStatusLabel]}
        className="mt-3 rounded-xl border border-border bg-card"
        onClear={() => onStatusChange('')}
        onOpenChange={setFiltersOpen}
        open={filtersOpen}
      >
        <FormSection.Picker
          label="Status"
          onPick={onStatusChange}
          options={[{ value: '', label: 'All' }, ...statusOptions]}
          value={selectedStatus}
        />
      </FiltersSheet>
    </section>
  );
}
