import { Check } from 'lucide-react';

import { cn } from '~/lib/utils';

/** The round complete/reopen control, shared by the list and the task screen. */
export function TaskCheck({
  title,
  completed,
  disabled,
  onToggle,
  className,
}: {
  title: string;
  completed: boolean;
  disabled?: boolean;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <button
      aria-checked={completed}
      aria-label={completed ? `Reopen ${title}` : `Complete ${title}`}
      className={cn(
        'flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors',
        'focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2',
        completed
          ? 'border-primary bg-primary text-primary-foreground'
          : 'border-control-border text-transparent hover:border-primary hover:text-primary',
        className,
      )}
      disabled={disabled}
      onClick={onToggle}
      role="checkbox"
      type="button"
    >
      <Check aria-hidden className="size-3" strokeWidth={3} />
    </button>
  );
}
