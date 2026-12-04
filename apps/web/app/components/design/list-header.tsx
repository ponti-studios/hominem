import { Link } from 'react-router';

import { cn } from '~/lib/utils';

type ListHeaderProps = {
  title: React.ReactNode;
  /** Count shown as a small mono pill beside the title. */
  count?: number;
  description?: React.ReactNode;
  /** Trailing action node: a button, a dialog trigger, anything. */
  action?: React.ReactNode;
  /** Link action, rendered as a small outlined button. */
  actionLabel?: string;
  actionTo?: string;
  className?: string;
};

/**
 * The header that caps a list: a tinted strip with a larger title, an
 * optional count pill, and a trailing action vertically aligned with the
 * title. First child of a SectionCard (or any rounded surface) so the strip
 * follows the card's corners. Design study: docs/design/list-header.html.
 */
export function ListHeader({
  title,
  count,
  description,
  action,
  actionLabel,
  actionTo,
  className,
}: ListHeaderProps) {
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-3 border-b border-border bg-muted px-5 py-3.5',
        className,
      )}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h2 className="truncate text-[17px] font-semibold tracking-[-0.01em] text-foreground">
            {title}
          </h2>
          {count != null ? (
            <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">
              {count}
            </span>
          ) : null}
        </div>
        {description ? (
          <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
      {!action && actionLabel && actionTo ? (
        <Link
          to={actionTo}
          viewTransition
          className="shrink-0 rounded-xl border border-border bg-card px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          {actionLabel}
        </Link>
      ) : null}
    </div>
  );
}
