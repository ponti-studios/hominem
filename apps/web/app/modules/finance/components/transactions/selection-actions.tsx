import { Ellipsis, Sparkles, X } from 'lucide-react';
import { AnimatePresence, m, useReducedMotion } from 'motion/react';

import { ScrollArea } from '~/components/design';
import { cn } from '~/lib/utils';

export type CategoryChip = { id: string; name: string; suggested?: boolean };

type SelectionActionsProps = {
  count: number;
  /** The selection's net amount, already formatted. Null when it can't be summed honestly. */
  total: string | null;
  /** How many results exist in all; null once everything is already selected. */
  selectAllCount: number | null;
  onSelectAll: () => void;
  onClear: () => void;
  chips: CategoryChip[];
  onPickCategory: (categoryId: string) => void;
  onMoreCategories: () => void;
  busy?: boolean;
  /** The ⋯ menu; style its trigger with `selectionIconButtonClass`. */
  menu: React.ReactNode;
};

/** Round, quiet button for the dark tray. */
export const selectionIconButtonClass =
  'inline-flex size-10 shrink-0 items-center justify-center rounded-full text-background outline-none transition-colors hover:bg-background/15 focus-visible:ring-2 focus-visible:ring-background/60 active:scale-95';

const chipClass =
  'mr-2 inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-medium whitespace-nowrap outline-none transition-[background-color,transform] focus-visible:ring-2 focus-visible:ring-background/60 active:scale-[0.97] disabled:opacity-50';

/**
 * What the bottom bar holds once rows are ticked: how many, what they add up
 * to, and the categories you're most likely to want, one tap each.
 */
export function SelectionActions({
  count,
  total,
  selectAllCount,
  onSelectAll,
  onClear,
  chips,
  onPickCategory,
  onMoreCategories,
  busy = false,
  menu,
}: SelectionActionsProps) {
  const reduceMotion = useReducedMotion();
  const figure = total ?? `${count} selected`;

  return (
    <>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label="Clear selection"
          onClick={onClear}
          className={selectionIconButtonClass}
        >
          <X aria-hidden className="size-5" />
        </button>
        <div className="min-w-0 flex-1 px-1">
          <p
            className="flex items-center gap-2 font-mono text-[10px] tracking-[0.16em] text-background/60 uppercase"
            data-slot="finance-selection-count"
          >
            <span>{count} selected</span>
            {selectAllCount !== null ? (
              <button
                type="button"
                onClick={onSelectAll}
                className="-my-2 py-2 tracking-[0.16em] text-background/90 uppercase underline underline-offset-4 outline-none hover:text-background focus-visible:ring-2 focus-visible:ring-background/60"
              >
                Select all {selectAllCount}
              </button>
            ) : null}
          </p>
          <AnimatePresence mode="popLayout" initial={false}>
            <m.p
              animate={{ opacity: 1, transform: 'translateY(0px)' }}
              className="truncate text-xl leading-tight font-semibold tabular-nums"
              exit={{ opacity: 0, transform: reduceMotion ? 'none' : 'translateY(-4px)' }}
              initial={{ opacity: 0, transform: reduceMotion ? 'none' : 'translateY(4px)' }}
              key={figure}
              transition={{ duration: reduceMotion ? 0.08 : 0.14, ease: [0.23, 1, 0.32, 1] }}
            >
              {figure}
            </m.p>
          </AnimatePresence>
        </div>
        {menu}
      </div>
      <ScrollArea aria-label="Set category" className="px-1">
        {chips.map((chip) => (
          <button
            key={chip.id}
            type="button"
            disabled={busy}
            onClick={() => onPickCategory(chip.id)}
            className={cn(
              chipClass,
              chip.suggested
                ? 'border-primary bg-primary text-primary-foreground hover:bg-primary/90'
                : 'border-background/20 text-background hover:bg-background/15',
            )}
          >
            {chip.suggested ? <Sparkles aria-hidden className="size-3.5" /> : null}
            {chip.name}
          </button>
        ))}
        <button
          type="button"
          onClick={onMoreCategories}
          className={cn(
            chipClass,
            'border-dashed border-background/30 text-background/80 hover:bg-background/15',
          )}
        >
          <Ellipsis aria-hidden className="size-4" />
          All categories
        </button>
      </ScrollArea>
    </>
  );
}
