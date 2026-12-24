import { cn } from '~/lib/utils';

type PageWidth = 'full' | 'wide' | 'column' | 'prose';

const WIDTH_CLASS: Record<PageWidth, string> = {
  full: '',
  wide: 'max-w-7xl',
  column: 'max-w-3xl',
  prose: 'max-w-2xl',
};

/**
 * Optional content measure inside the app shell's page gutter. The shell owns
 * outer padding and vertical clearance; pages choose a readable width here when
 * their content needs one.
 */
export function PageContainer({
  width = 'full',
  className,
  children,
}: {
  width?: PageWidth;
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={cn('w-full', WIDTH_CLASS[width], className)}>{children}</div>;
}
