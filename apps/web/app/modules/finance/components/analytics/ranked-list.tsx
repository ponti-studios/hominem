import { ListHeader } from '@ponti-studios/ui/data-display';
import { BlockSkeleton } from '@ponti-studios/ui/feedback';
import { SectionCard } from '@ponti-studios/ui/layout';
type RankedRow = { key: string; label: string; detail: string; value: string; share: number };

/** A card of rows ranked by amount, each with a bar showing its size against the biggest. */
export function RankedList({
  title,
  rows,
  loading,
  error,
}: {
  title: string;
  rows: RankedRow[];
  loading: boolean;
  error: string | null;
}) {
  if (!loading && !error && rows.length === 0) return null;
  return (
    <SectionCard>
      <ListHeader title={title} />
      {loading ? (
        <div className="space-y-3 p-5">
          <BlockSkeleton label={`Loading ${title}`} />
          <BlockSkeleton label={`Loading ${title}`} />
        </div>
      ) : error ? (
        <p role="alert" className="p-5 text-sm text-destructive">
          {error}
        </p>
      ) : (
        <ol className="divide-y divide-border">
          {rows.map((row) => (
            <li key={row.key} className="px-4 py-3 sm:px-5">
              <div className="flex items-baseline justify-between gap-4">
                <span className="min-w-0 truncate font-medium text-foreground">{row.label}</span>
                <span className="shrink-0 text-sm font-medium text-foreground tabular-nums">
                  {row.value}
                </span>
              </div>
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${row.share}%` }}
                />
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">{row.detail}</p>
            </li>
          ))}
        </ol>
      )}
    </SectionCard>
  );
}
