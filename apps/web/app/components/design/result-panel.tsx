import { cn } from '~/lib/utils';

import { type Tone, toneText } from './tone';

/**
 * The live answer to what's being typed, right next to the control that changes it.
 *
 * One answer: a single `Value`, with at most one `Label` beside it. Never two numbers, because a
 * reader can't tell what they're comparing. One text size; color carries the meaning (`Label` is
 * muted, `Value` takes a tone when it is good, off or bad).
 */
function ResultPanelRoot({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <p
      aria-live="polite"
      className={cn(
        'flex h-12 items-center justify-center gap-2.5 rounded-xl bg-muted px-3 text-[15px]',
        className,
      )}
    >
      {children}
    </p>
  );
}

/** Names or counts what's beside it: "Hominem", "months". */
function Label({ children }: { children: React.ReactNode }) {
  return <span className="text-muted-foreground">{children}</span>;
}

/** An amount or count: "$22,061.20", "38". Give it a tone when it's the one that differs. */
function Value({ tone = 'ok', children }: { tone?: Tone; children: React.ReactNode }) {
  return <span className={cn('font-medium tabular-nums', toneText[tone])}>{children}</span>;
}

export const ResultPanel = Object.assign(ResultPanelRoot, { Label, Value });
