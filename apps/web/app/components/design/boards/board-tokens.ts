import { colorThemes, radii } from '@ponti-studios/ui/tokens';
import type { CSSProperties } from 'react';

export type BoardMode = 'light' | 'dark';

type BoardStyle = CSSProperties & Record<`--${string}`, string>;

// Omiro's theme tokens map the shared UI palette to these app font families.
const SANS = 'Geist, ui-sans-serif, system-ui, -apple-system, "SF Pro Text", sans-serif';
const MONO = '"Geist Mono", ui-monospace, "SF Mono", Menlo, monospace';
const SERIF = 'Fraunces, ui-serif, Georgia, "Times New Roman", serif';

/** CSS custom properties for a design board, driven by the live Omiro theme tokens. */
export function boardTokens(mode: BoardMode = 'light'): BoardStyle {
  const colors = colorThemes[mode];
  const boardMat =
    mode === 'dark'
      ? `color-mix(in srgb, ${colors.background} 90%, ${colors['overlay-scrim']})`
      : `color-mix(in srgb, ${colors.secondary} 68%, ${colors['border-default']})`;

  return {
    '--bg': colors.background,
    '--card': colors.card,
    '--secondary': colors.secondary,
    '--sand': colors.secondary,
    '--mutedfill': colors.muted,
    '--ink': colors['text-primary'],
    '--ink2': colors['text-secondary'],
    '--ink3': `color-mix(in srgb, ${colors['text-secondary']} 70%, ${colors.background})`,
    '--primary': colors.primary,
    '--onprimary': colors['primary-foreground'],
    '--accent': colors.accent,
    '--border': colors['border-default'],
    '--border2': `color-mix(in srgb, ${colors['border-default']} 78%, ${colors['control-border']})`,
    '--control': colors['control-border'],
    '--danger': colors.destructive,
    '--dangerbg': colors['destructive-subtle'],
    '--amber': colors.warning,
    '--amberbg': `color-mix(in srgb, ${colors.warning} 20%, ${colors.card})`,
    '--shadow': colors['overlay-scrim'],
    '--board': boardMat,
    '--sans': SANS,
    '--mono': MONO,
    '--serif': SERIF,
    '--radius-card': `${radii['2xl']}px`,
    '--radius-pill': `${radii.full}px`,
  };
}
