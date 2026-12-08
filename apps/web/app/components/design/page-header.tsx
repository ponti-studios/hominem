import { cn } from '~/lib/utils';

type PageHeaderProps = {
  title: React.ReactNode;
  description?: React.ReactNode;
  badges?: React.ReactNode;
  back?: React.ReactNode;
  actions?: React.ReactNode;
  /** Puts the back link, title and actions on one row. */
  inline?: boolean;
};

/**
 * The only page title. Actions share the title's row. With a back link they sit on its row
 * above instead, unless `inline` puts all three on one row.
 */
export function PageHeader({ title, description, badges, back, actions, inline }: PageHeaderProps) {
  const heading = (
    <h1
      className={cn(
        'text-balance text-3xl font-semibold text-foreground sm:text-4xl',
        !inline && back && 'mt-1',
      )}
      style={{ letterSpacing: '-0.03em', lineHeight: 1.05 }}
    >
      {title}
    </h1>
  );
  const subtitle = description ? (
    <p className={cn('text-sm text-muted-foreground', inline ? 'mt-1' : 'mt-2')}>{description}</p>
  ) : null;
  const actionRow = actions ? (
    <div className="flex flex-wrap items-center gap-2">{actions}</div>
  ) : null;

  if (inline) {
    return (
      <header className="mb-6 flex flex-wrap items-center gap-x-3 gap-y-2">
        {back}
        <div className="min-w-0 flex-1 basis-48">
          {heading}
          {subtitle}
          {badges ? <div className="mt-3 flex flex-wrap gap-2">{badges}</div> : null}
        </div>
        {actionRow}
      </header>
    );
  }

  return (
    <header className="mb-6">
      {back ? (
        <>
          <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <div className="flex min-w-0 items-center gap-3">{back}</div>
            {actionRow}
          </div>
          {heading}
        </>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">{heading}</div>
          {actionRow}
        </div>
      )}
      {subtitle}
      {badges ? <div className="mt-3 flex flex-wrap gap-2">{badges}</div> : null}
    </header>
  );
}
