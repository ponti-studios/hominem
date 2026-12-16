import { describe, expect, it } from 'vitest';

import {
  fadeAmount,
  mixColor,
  NOTE_FADE_ROWS,
  noteRowType,
} from '~/components/inbox/note-row-tone';

describe('noteRowType', () => {
  it('sets the newest title larger than the rest', () => {
    expect(noteRowType(0).fontSize).toBeGreaterThan(noteRowType(1).fontSize);
    expect(noteRowType(0).lines).toBeGreaterThan(noteRowType(1).lines);
  });

  it('keeps every title after the first the same size', () => {
    expect(noteRowType(1)).toEqual(noteRowType(40));
  });
});

describe('fadeAmount', () => {
  it('starts at none, grows down the list, and stops fading after the last fade row', () => {
    expect(fadeAmount(0)).toBe(0);
    expect(fadeAmount(NOTE_FADE_ROWS)).toBe(1);
    expect(fadeAmount(NOTE_FADE_ROWS + 20)).toBe(1);
    expect(fadeAmount(3)).toBeGreaterThan(fadeAmount(2));
  });
});

describe('mixColor', () => {
  it('mixes two hex colors', () => {
    expect(mixColor('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mixColor('#fff', '#000', 0)).toBe('#ffffff');
  });

  it('reads rgb colors too', () => {
    expect(mixColor('rgb(0, 0, 0)', 'rgba(100, 200, 50, 0.6)', 1)).toBe('#64c832');
  });

  it('keeps the first color when one cannot be read', () => {
    expect(mixColor('#102030', 'hotpink', 0.5)).toBe('#102030');
  });
});
