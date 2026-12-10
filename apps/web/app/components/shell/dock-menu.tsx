import { type ComponentProps, type ReactNode, useCallback, useState } from 'react';
import { Link } from 'react-router';

import { DropdownMenuContent, DropdownMenuItem } from '~/components/ui/dropdown-menu';

/** Space between the dock's top edge and the bottom of any menu above it. */
const GAP_ABOVE_DOCK = 14;

/**
 * The one list style every dock menu shares: opens above the dock, big rows, icon then label.
 * Radix measures its offset from the button that opened it, and buttons differ in height, so
 * the offset is corrected to measure from the dock's top edge instead.
 */
export function DockMenuContent({
  className,
  ...props
}: ComponentProps<typeof DropdownMenuContent>) {
  const [offset, setOffset] = useState(GAP_ABOVE_DOCK);
  const measure = useCallback((node: HTMLDivElement | null) => {
    const dock = node ? document.querySelector('[data-dock]') : null;
    const trigger = dock?.querySelector('[data-state="open"]');
    if (dock && trigger) {
      setOffset(
        GAP_ABOVE_DOCK + trigger.getBoundingClientRect().top - dock.getBoundingClientRect().top,
      );
    }
  }, []);

  return (
    <DropdownMenuContent
      align="center"
      className={`flex w-64 flex-col gap-1 rounded-2xl p-2.5 ${className ?? ''}`}
      ref={measure}
      side="top"
      sideOffset={offset}
      {...props}
    />
  );
}

const rowClass = 'gap-3.5 rounded-xl px-3.5 py-3 text-sm data-[active=true]:bg-secondary';

type DockMenuItemProps = {
  icon: ReactNode;
  label: string;
  /** Small trailing text, like a keyboard shortcut. */
  hint?: string;
  active?: boolean;
} & ({ to: string; onSelect?: never } | { to?: never; onSelect: (event: Event) => void });

export function DockMenuItem({ icon, label, hint, active, to, onSelect }: DockMenuItemProps) {
  const content = (
    <>
      {icon}
      {label}
      {hint ? (
        <kbd className="text-muted-foreground ml-auto font-mono text-[11px]">{hint}</kbd>
      ) : null}
    </>
  );
  if (to) {
    return (
      <DropdownMenuItem asChild className={rowClass} data-active={active}>
        <Link aria-current={active ? 'page' : undefined} to={to} viewTransition>
          {content}
        </Link>
      </DropdownMenuItem>
    );
  }
  return (
    <DropdownMenuItem className={rowClass} data-active={active} onSelect={onSelect}>
      {content}
    </DropdownMenuItem>
  );
}
