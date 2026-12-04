import { SegmentedControl } from '@ponti-studios/ui/primitives';

import type { Priority } from '~/hooks/use-task-form-draft';
import { cn } from '~/lib/utils';

const OPTIONS: { value: Priority; label: string; tone: string }[] = [
  { value: 'low', label: 'Low', tone: 'bg-muted-foreground/50' },
  { value: 'medium', label: 'Medium', tone: 'bg-warning' },
  { value: 'high', label: 'High', tone: 'bg-destructive' },
];

function isPriority(value: string): value is Priority {
  return OPTIONS.some((option) => option.value === value);
}

export function PriorityPicker({
  value,
  onChange,
}: {
  value: Priority;
  onChange: (value: Priority) => void;
}) {
  return (
    <SegmentedControl
      className="w-full [&>[data-slot=segmented-control-item]]:flex-1"
      label="Priority"
      onValueChange={(next) => {
        const [selected] = next;
        if (selected && isPriority(selected)) onChange(selected);
      }}
      options={OPTIONS.map((option) => ({
        value: option.value,
        label: (
          <span className="inline-flex items-center gap-2">
            <span aria-hidden className={cn('size-1.5 rounded-full', option.tone)} />
            {option.label}
          </span>
        ),
      }))}
      value={[value]}
    />
  );
}
