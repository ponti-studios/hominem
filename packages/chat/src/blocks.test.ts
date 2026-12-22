import { describe, expect, it } from 'vitest';

import empty from '../fixtures/blocks/empty.json';
import groceries from '../fixtures/blocks/groceries.json';
import longLabels from '../fixtures/blocks/long-labels.json';
import unknownType from '../fixtures/blocks/unknown-type.json';
import { MAX_LIST_ROWS, parseBlock } from './blocks';

describe('parseBlock', () => {
  it.each([groceries, longLabels, empty])('accepts the $id example', (fixture) => {
    expect(parseBlock(fixture).status).toBe('ready');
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
});
