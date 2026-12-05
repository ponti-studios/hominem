type PageHeaderProps = {
  /** Where you are: the domain, or the parent page on a child route. */
  eyebrow: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  badges?: React.ReactNode;
  back?: React.ReactNode;
  actions?: React.ReactNode;
};

/**
 * The only page title. The label row keeps its height with or without actions,
 * so the title doesn't jump between pages.
 */
export function PageHeader({
  eyebrow,
  title,
  description,
  badges,
  back,
  actions,
}: PageHeaderProps) {
  return (
    <header className="mb-6">
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 items-center gap-3">
          {back}
          <p className="flex items-center gap-2 font-mono text-[11px] tracking-[0.18em] uppercase">
            <span aria-hidden className="inline-block size-1.5 rounded-full bg-primary" />
            <span className="text-muted-foreground">{eyebrow}</span>
          </p>
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      <h1
        className="mt-1 text-balance text-3xl font-semibold text-foreground sm:text-4xl"
        style={{ letterSpacing: '-0.03em', lineHeight: 1.05 }}
      >
        {title}
      </h1>
      {description ? <p className="mt-2 text-sm text-muted-foreground">{description}</p> : null}
      {badges ? <div className="mt-3 flex flex-wrap gap-2">{badges}</div> : null}
    </header>
  );
}
