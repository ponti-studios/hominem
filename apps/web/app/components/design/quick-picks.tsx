import { Button } from '~/components/ui/button';
import { cn } from '~/lib/utils';

type QuickPicksProps = {
  options: readonly { label: string; value: string }[];
  onPick: (value: string) => void;
  className?: string;
};

/** A row of one-tap amounts that fill in the field above them. */
export function QuickPicks({ options, onPick, className }: QuickPicksProps) {
  return (
    <div className={cn('flex flex-wrap justify-center gap-2', className)}>
      {options.map((option) => (
        <Button
          className="rounded-full"
          key={option.value}
          onClick={() => onPick(option.value)}
          size="sm"
          type="button"
          variant="outline"
        >
          {option.label}
        </Button>
      ))}
    </div>
  );
}
