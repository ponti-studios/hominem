import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { colorThemes } from '@ponti-studios/ui/tokens';
import { describe, expect, it } from 'vitest';

import { darkColors, lightColors } from '~/components/theme/tokens';

function luminance(hex: string) {
  const channels = [1, 3, 5].map((start) => {
    const value = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(foreground: string, background: string) {
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

const AA_TEXT = 4.5;

describe.each([
  ['light', lightColors],
  ['dark', darkColors],
])('%s palette contrast', (_mode, colors) => {
  it('keeps body and muted text readable on the ground and on cards', () => {
    expect(contrast(colors.foreground, colors.background)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrast(colors.foreground, colors.card)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrast(colors.mutedForeground, colors.background)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrast(colors.mutedForeground, colors.card)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it('keeps text on action and destructive fills readable', () => {
    expect(contrast(colors.primaryForeground, colors.primary)).toBeGreaterThanOrEqual(AA_TEXT);
    expect(contrast(colors.destructiveForeground, colors.destructive)).toBeGreaterThanOrEqual(
      AA_TEXT,
    );
    expect(contrast(colors.destructiveText, colors.card)).toBeGreaterThanOrEqual(AA_TEXT);
  });

  it('keeps text readable on the quiet fills', () => {
    for (const fill of [colors.secondary, colors.muted, colors.accent, colors.destructiveSubtle]) {
      expect(contrast(colors.foreground, fill)).toBeGreaterThanOrEqual(AA_TEXT);
    }
    expect(contrast(colors.primaryText, colors.background)).toBeGreaterThanOrEqual(AA_TEXT);
  });
});

it('takes every color from the shared studio palette', () => {
  for (const colors of [lightColors, darkColors]) {
    for (const value of Object.values(colors)) {
      expect([...Object.values(colorThemes.light), ...Object.values(colorThemes.dark)]).toContain(
        value,
      );
    }
  }
});

describe('design boundary', () => {
  const root = join(__dirname, '../../..');
  const sources = ['app', 'components'].flatMap((dir) =>
    readdirSync(join(root, dir), { recursive: true, encoding: 'utf8' })
      .filter((name) => /\.tsx?$/.test(name) && !name.includes('.stories.'))
      .filter((name) => !(dir === 'components' && name.startsWith('theme')))
      .map((name) => join(dir, name)),
  );
  const offenders = (pattern: RegExp) =>
    sources.filter((file) => pattern.test(readFileSync(join(root, file), 'utf8')));

  it('keeps color literals out of screens and components', () => {
    expect(offenders(/['"`](#[0-9a-fA-F]{3,8}|rgba?\()/)).toEqual([]);
  });

  it('keeps gradients and heavy type from coming back', () => {
    expect(offenders(/backgroundImage|fontWeight: '[89]00'/)).toEqual([]);
  });

  it('keeps glass to the composer', () => {
    expect(offenders(/expo-glass-effect/)).toEqual(['components/composer/Composer.tsx']);
  });
});
