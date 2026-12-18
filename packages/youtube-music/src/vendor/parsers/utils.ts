import {
  ICON_TYPE,
  MENU_ITEMS,
  MNIR,
  NAVIGATION_BROWSE_ID,
  findObjectsByKey,
  nav,
} from '../nav.ts';
import { has, isDigits, jsonEqual, toAsciiDigits } from './py.ts';

export const DOT_SEPARATOR_RUN = { text: ' • ' } as const;

export function parseMenuPlaylists(data: any, result: Record<string, any>): void {
  const menuItems = nav(data, MENU_ITEMS, true);
  if (menuItems == null) return;
  for (const { [MNIR]: item } of findObjectsByKey(menuItems, MNIR)) {
    const icon = nav(item, ICON_TYPE);
    let watchKey: string;
    if (icon === 'MUSIC_SHUFFLE') watchKey = 'shuffleId';
    else if (icon === 'MIX') watchKey = 'radioId';
    else continue;

    const watchId =
      nav(item, ['navigationEndpoint', 'watchPlaylistEndpoint', 'playlistId'], true) ||
      nav(item, ['navigationEndpoint', 'watchEndpoint', 'playlistId'], true);
    if (watchId) result[watchKey] = watchId;
  }
}

export function getItemText(
  item: any,
  index: number,
  runIndex = 0,
  noneIfAbsent = false,
): string | null {
  const column = getFlexColumnItem(item, index);
  if (!column) return null;
  if (noneIfAbsent && column.text.runs.length < runIndex + 1) return null;
  return nav(column, ['text', 'runs', runIndex, 'text']);
}

export function getFlexColumnItem(item: any, index: number): any | null {
  const columns: any[] = nav(item, ['flexColumns']);
  if (columns.length <= index) return null;
  const renderer = nav(columns, [index, 'musicResponsiveListItemFlexColumnRenderer']);
  if (!has(renderer, 'text') || !has(renderer.text, 'runs')) return null;
  return renderer;
}

export function getFixedColumnItem(item: any, index: number): any | null {
  const renderer = nav(item, ['fixedColumns', index, 'musicResponsiveListItemFixedColumnRenderer']);
  if (!has(renderer, 'text') || !has(renderer.text, 'runs')) return null;
  return renderer;
}

export function getDotSeparatorIndex(runs: readonly any[]): number {
  const index = runs.findIndex((run) => jsonEqual(run, DOT_SEPARATOR_RUN));
  return index === -1 ? runs.length : index;
}

export function parseDuration(duration: string | null | undefined): number | null {
  if (!duration || !duration.trim()) return null;
  const parts = duration.trim().split(':');
  if (!parts.every(isDigits)) return null;
  const multipliers = [1, 60, 3600];
  let seconds = 0;
  parts.reverse().forEach((part, i) => {
    if (i < multipliers.length)
      seconds += multipliers[i]! * Number.parseInt(toAsciiDigits(part), 10);
  });
  return seconds;
}

export function parseIdName(subRun: any): { id: string | null; name: string | null } {
  return {
    id: nav(subRun, NAVIGATION_BROWSE_ID, true) ?? null,
    name: nav(subRun, ['text'], true) ?? null,
  };
}

export function toInt(text: string): number | null {
  const digits = toAsciiDigits(text.normalize('NFKD')).replace(/\D/g, '');
  return digits === '' ? null : Number.parseInt(digits, 10);
}

const MAGNITUDES: Record<string, number> = {
  k: 1e3,
  m: 1e6,
  b: 1e9,
  md: 1e9,
  mil: 1e3,
  mi: 1e6,
  bi: 1e9,
  'tsd.': 1e3,
  'mio.': 1e6,
  'mrd.': 1e9,
  mln: 1e6,
  'mln.': 1e6,
  mld: 1e9,
  'mld.': 1e9,
  'tis.': 1e3,
  'тыс.': 1e3,
  млн: 1e6,
  млрд: 1e9,
  mn: 1e6,
  mr: 1e9,
  ألف: 1e3,
  مليون: 1e6,
  مليار: 1e9,
  हज़ार: 1e3,
  लाख: 1e5,
  करोड़: 1e7,
  ہزار: 1e3,
  لاکھ: 1e5,
  کروڑ: 1e7,
  ارب: 1e9,
};
const LANGUAGE_MAGNITUDES: Record<string, Record<string, number>> = {
  tr: { b: 1e3 },
};
const CJK_MAGNITUDES: Record<string, number> = {
  千: 1e3,
  万: 1e4,
  萬: 1e4,
  億: 1e8,
  亿: 1e8,
  천: 1e3,
  만: 1e4,
  억: 1e8,
};

export function parseCount(text: string | null | undefined, language = 'en'): number | null {
  if (!text) return null;
  const normalized = toAsciiDigits(text.replace(/[\u200e\u200f\u202a-\u202e]/g, ''))
    .replace(/[\u00a0\u202f]/g, ' ')
    .trim();
  const match = /^(\d[\d.,]*)\s*(\S*)/u.exec(normalized);
  if (!match) return null;
  const number = match[1]!.replace(/[.,]$/, '');
  const word = match[2]!.toLowerCase();

  let magnitude = LANGUAGE_MAGNITUDES[language]?.[word] ?? MAGNITUDES[word];
  if (magnitude === undefined) magnitude = CJK_MAGNITUDES[[...word][0] ?? ''];

  const isDecimal = /^\d+[.,]\d{1,2}$/.test(number);
  if (magnitude === undefined) {
    if (isDecimal && word !== '') return null;
    return Number.parseInt(number.replace(/[.,]/g, ''), 10);
  }
  const value = isDecimal
    ? Number.parseFloat(number.replace(',', '.'))
    : Number.parseInt(number.replace(/[.,]/g, ''), 10);
  return Math.round(value * magnitude);
}

export function sumTotalDuration(item: { tracks?: readonly any[] }): number {
  if (!item.tracks) return 0;
  return item.tracks.reduce(
    (sum, track) => sum + (Number.isInteger(track?.duration_seconds) ? track.duration_seconds : 0),
    0,
  );
}

export type TextRun = { text: string } | { text: string; url: string };

export function parseDescriptionRuns(runs: unknown): [string, TextRun[]] {
  if (!Array.isArray(runs)) return ['', []];
  let description = '';
  const descriptionRuns: TextRun[] = [];
  for (const run of runs) {
    description += run.text;
    const link = nav(run, ['navigationEndpoint', 'urlEndpoint', 'url'], true);
    descriptionRuns.push(link != null ? { text: run.text, url: link } : { text: run.text });
  }
  return [description, descriptionRuns];
}
