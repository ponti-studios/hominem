import { describe, expect, it } from 'vitest';

import capture from '../fixtures/blocks/capture.json';
import empty from '../fixtures/blocks/empty.json';
import groceries from '../fixtures/blocks/groceries.json';
import longLabels from '../fixtures/blocks/long-labels.json';
import spendingChart from '../fixtures/blocks/spending-chart.json';
import unknownType from '../fixtures/blocks/unknown-type.json';
import { MAX_LIST_ROWS, parseBlock } from './blocks';

describe('parseBlock', () => {
  it.each([capture, groceries, longLabels, empty, spendingChart])(
    'accepts the $id example',
    (fixture) => {
      expect(parseBlock(fixture).status).toBe('ready');
    },
  );

  it.each([
    ['a mark it cannot draw', { mark: 'donut' }],
    ['a second series', { series: [...spendingChart.data.series, ...spendingChart.data.series] }],
    ['a negative bar', { series: [{ name: 'Spent', points: [{ x: 'Rent', y: -1 }] }] }],
  ])('falls back to text for %s', (_, change) => {
    const block = { ...spendingChart, data: { ...spendingChart.data, ...change } };

    expect(parseBlock(block)).toEqual({ status: 'fallback', fallback: spendingChart.fallback });
  });

  it('keeps the grocery total equal to the sum of its rows', () => {
    const cents = (amount: number) => Math.round(amount * 100);
    const sum = groceries.data.rows.reduce((total, row) => total + cents(row.value.amount), 0);

    expect(sum).toBe(cents(groceries.data.total.amount));
  });

  it.each([
    ['an unknown type', unknownType],
    ['a newer version', { ...groceries, version: 2 }],
    ['bad data', { ...groceries, data: { title: 'Groceries' } }],
    [
      'a date that is not a day',
      { ...groceries, data: { title: 'x', rows: [{ id: 'r', title: 't', date: 'Dec 21' }] } },
    ],
    [
      'more rows than the cap',
      {
        ...groceries,
        data: {
          title: 'x',
          rows: Array.from({ length: MAX_LIST_ROWS + 1 }, (_, i) => ({ id: `${i}`, title: 't' })),
        },
      },
    ],
  ])('falls back to text for %s', (_name, input) => {
    expect(parseBlock(input).status).toBe('fallback');
  });

  it.each([null, 'list', {}, { fallback: '' }])('rejects %j outright', (input) => {
    expect(parseBlock(input)).toEqual({ status: 'invalid' });
  });

  it('ignores a field a newer server added', () => {
    expect(parseBlock({ ...groceries, later: true }).status).toBe('ready');
  });

  it('accepts internal hrefs and rejects external or protocol-relative ones', () => {
    const withHref = (href: string) => ({
      ...groceries,
      data: {
        ...groceries.data,
        rows: [{ id: 'r', title: 'Account', href }],
      },
    });
    expect(parseBlock(withHref('/finance/accounts/abc')).status).toBe('ready');
    expect(parseBlock(withHref('//evil.example/accounts')).status).toBe('fallback');
    expect(parseBlock(withHref('https://evil.example/accounts')).status).toBe('fallback');
  });
});
