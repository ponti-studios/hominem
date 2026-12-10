type PageHeaderProps = {
  title: React.ReactNode;
  description?: React.ReactNode;
  /** The one number the page is about, shown large under the title. */
  figure?: React.ReactNode;
  badges?: React.ReactNode;
  actions?: React.ReactNode;
};

/** The only page title. Actions share the title's row. */
export function PageHeader({ title, description, figure, badges, actions }: PageHeaderProps) {
  return (
    <header className="mb-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h1
            className="text-balance text-3xl font-semibold text-foreground sm:text-4xl"
            style={{ letterSpacing: '-0.03em', lineHeight: 1.05 }}
          >
            {title}
          </h1>
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {description ? <p className="mt-2 text-sm text-muted-foreground">{description}</p> : null}
      {figure ? (
        <p className="mt-4 text-5xl font-medium tabular-nums tracking-tight text-foreground">
          {figure}
        </p>
      ) : null}
      {badges ? <div className="mt-3 flex flex-wrap gap-2">{badges}</div> : null}
    </header>
  );
}
