import { m } from 'motion/react';
import { useId } from 'react';

import { cn } from '~/lib/utils';

/** Raised surface every domain builds on. Same shape as the kit's SurfacePanel. */
export function SectionCard({
  children,
  className,
  index = 0,
}: {
  children: React.ReactNode;
  className?: string;
  index?: number;
}) {
  return (
    <m.section
      animate={{ opacity: 1, y: 0 }}
      className={cn('overflow-hidden rounded-3xl border border-border bg-card', className)}
      initial={{ opacity: 0, y: 16 }}
      transition={{
        delay: Math.min(index * 0.06, 0.3),
        type: 'spring',
        stiffness: 280,
        damping: 30,
      }}
    >
      {children}
    </m.section>
  );
}

/** Small label + big tabular figure. Used for stat strips and overviews. */
export function Stat({
  label,
  value,
  sub,
  tone = 'default',
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: 'default' | 'danger';
}) {
  return (
    <div className="min-w-0">
      <p className="truncate font-mono text-[10px] tracking-[0.16em] text-muted-foreground uppercase">
        {label}
      </p>
      <p
        className={cn(
          'mt-1 truncate text-2xl font-semibold tabular-nums',
          tone === 'danger' ? 'text-destructive-text' : 'text-foreground',
        )}
      >
        {value}
      </p>
      {sub ? <p className="mt-0.5 truncate text-[13px] text-muted-foreground">{sub}</p> : null}
    </div>
  );
}

/** Shared empty/error/loading panel so domains stop hand-rolling variants. */
export function PanelState({
  title,
  description,
  icon,
  action,
}: {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
      {icon ? (
        <span className="hairline flex size-12 items-center justify-center rounded-sm bg-muted text-muted-foreground [&_svg]:size-5">
          {icon}
        </span>
      ) : null}
      <p className="text-[15px] font-medium text-foreground">{title}</p>
      {description ? (
        <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">{description}</p>
      ) : null}
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}

/** Shared tab-like filter control (Open / Completed / All …). */
export function FilterTabs<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  surface = 'default',
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  /** `inset` sits inside a muted list row, so it takes the card color and a dark pill. */
  surface?: 'default' | 'inset';
}) {
  const inset = surface === 'inset';
  // Unique per instance: two FilterTabs on one page must not fight over the
  // same shared-layout highlight.
  const activeLayoutId = useId();
  return (
    <div
      aria-label={ariaLabel}
      className={cn(
        'inline-flex items-center gap-0.5 rounded-full',
        inset ? 'bg-card p-0.5' : 'hairline bg-muted p-1',
      )}
      role="group"
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            aria-pressed={selected}
            className={cn(
              'relative whitespace-nowrap rounded-full text-[13px] font-medium transition-colors',
              inset ? 'px-3 py-1' : 'px-3.5 py-1.5',
              selected
                ? inset
                  ? 'text-background'
                  : 'text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground',
            )}
            onClick={() => onChange(option.value)}
            type="button"
          >
            {selected ? (
              <m.span
                className={cn(
                  'absolute inset-0 rounded-full',
                  inset ? 'bg-foreground' : 'bg-primary',
                )}
                layoutId={activeLayoutId}
                transition={{ type: 'spring', stiffness: 500, damping: 38 }}
              />
            ) : null}
            <span className="relative">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
