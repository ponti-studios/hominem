import { cn } from '~/lib/utils';

import { type Tone, toneChip, toneText } from './tone';

/** The live answer to what's being typed, right next to the control that changes it. */
export function ResultPanel({
  tone = 'ok',
  children,
  className,
}: {
  tone?: Tone;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <p
      aria-live="polite"
      className={cn(
        'flex items-center justify-center gap-2.5 rounded-xl bg-muted p-3',
        toneText[tone],
        className,
      )}
    >
      {children}
    </p>
  );
}

/** A small tinted tag for a change: "−3", "+$41.50", "Matches". */
export function DeltaChip({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return (
    <span className={cn('rounded-lg px-2 py-0.5 text-[13px] font-medium', toneChip[tone])}>
      {children}
    </span>
  );
}
