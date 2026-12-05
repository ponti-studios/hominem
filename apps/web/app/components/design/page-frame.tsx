import { cn } from '~/lib/utils';

/**
 * The one page column. The app layout wraps every signed-in route in it, so
 * routes never set their own max-width or outer padding.
 */
export function PageFrame({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={cn('mx-auto w-full max-w-5xl px-4 sm:px-6', className)}>{children}</div>;
}

/**
 * A narrower measure for forms and reading. Left-aligned inside the frame, so
 * the title stays on the same edge as every other page.
 */
export function NarrowColumn({ children }: { children: React.ReactNode }) {
  return <div className="w-full max-w-2xl">{children}</div>;
}
