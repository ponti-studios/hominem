import { cn } from '~/lib/utils';

import { type Tone, toneDot, toneText } from './tone';

/** A dot and a few words: "Matched 3d ago", "Never matched". Tone says how worried to be. */
export function StatusLabel({
  tone,
  children,
  icon,
  className,
}: {
  tone: Tone;
  children: React.ReactNode;
  /** Replaces the dot, for a done state like a check. */
  icon?: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-[13px]',
        tone === 'ok' ? 'text-muted-foreground' : toneText[tone],
        className,
      )}
    >
      {icon ?? <span aria-hidden className={cn('size-2 rounded-full', toneDot[tone])} />}
      {children}
    </span>
  );
}
