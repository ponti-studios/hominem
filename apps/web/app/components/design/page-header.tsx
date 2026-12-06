import { cn } from '~/lib/utils';

type PageHeaderProps = {
  title: React.ReactNode;
  description?: React.ReactNode;
  badges?: React.ReactNode;
  back?: React.ReactNode;
  actions?: React.ReactNode;
};

/** The only page title. A back link and actions get a row above it. */
export function PageHeader({ title, description, badges, back, actions }: PageHeaderProps) {
  return (
    <header className="mb-6">
      {back || actions ? (
        <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex min-w-0 items-center gap-3">{back}</div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      <h1
        className={cn(
          'text-balance text-3xl font-semibold text-foreground sm:text-4xl',
          (back || actions) && 'mt-1',
        )}
        style={{ letterSpacing: '-0.03em', lineHeight: 1.05 }}
      >
        {title}
      </h1>
      {description ? <p className="mt-2 text-sm text-muted-foreground">{description}</p> : null}
      {badges ? <div className="mt-3 flex flex-wrap gap-2">{badges}</div> : null}
    </header>
  );
}
