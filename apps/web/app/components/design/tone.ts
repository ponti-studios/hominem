/** How a state reads: normal, worth a look, or bad. Shared by every status, chip and figure. */
export type Tone = 'ok' | 'warning' | 'danger';

/** Text color for a figure or label. */
export const toneText: Record<Tone, string> = {
  ok: 'text-foreground',
  warning: 'text-warning-text',
  danger: 'text-destructive-text',
};

/** The small dot that sits beside a status. */
export const toneDot: Record<Tone, string> = {
  ok: 'bg-success',
  warning: 'bg-warning-text',
  danger: 'bg-destructive',
};
