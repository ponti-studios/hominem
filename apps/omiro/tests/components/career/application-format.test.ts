import { describe, expect, it } from 'vitest';

import {
  dayToLocal,
  formatPay,
  formatPayRange,
  linkHost,
  nextStep,
  parseLink,
  parsePay,
  timelineOf,
  toDay,
} from '~/components/career/application-format';

import { applicationDetail } from '../../fixtures/career-applications';

describe('pay', () => {
  it.each([
    ['', null],
    ['  ', null],
    ['120000', 120000],
    ['$120,000', 120000],
    ['£95.5k', 95500],
    ['120K', 120000],
    ['120k - 150k', undefined],
    ['lots', undefined],
  ])('reads %j', (text, amount) => expect(parsePay(text)).toBe(amount));

  it('shows whole units, and survives a currency that is not a code', () => {
    expect(formatPay(120000, 'GBP')).toBe('£120,000');
    expect(formatPay(120000, null)).toBe('$120,000');
    expect(formatPay(120000, 'pounds')).toBe('120,000 pounds');
  });

  it('shows a range only when it has two ends', () => {
    const range = { salaryCurrency: 'USD', salaryMax: 2000, salaryMin: 1000 };
    expect(formatPayRange(range)).toBe('$1,000 – $2,000');
    expect(formatPayRange({ ...range, salaryMin: null })).toBe('$2,000');
    expect(formatPayRange({ ...range, salaryMin: 2000 })).toBe('$2,000');
    expect(formatPayRange({ ...range, salaryMax: null, salaryMin: null })).toBeNull();
  });
});

describe('links', () => {
  it.each([
    ['', null],
    ['jobs.lever.co/acme', 'https://jobs.lever.co/acme'],
    [' https://acme.com/a?b=c ', 'https://acme.com/a?b=c'],
    ['not a link', undefined],
    ['acme', undefined],
    ['hakumi-dev://settings.page', undefined],
  ])('reads %j', (text, link) => expect(parseLink(text)).toBe(link));

  it('names the site', () => {
    expect(linkHost('https://www.acme.com:8080/a')).toBe('acme.com');
  });
});

it('keeps a day the same day in local time', () => {
  expect(toDay(dayToLocal('2026-05-14'))).toBe('2026-05-14');
});

it('offers no next step once an application is settled', () => {
  expect(nextStep('APPLIED')?.status).toBe('SCREENING');
  for (const status of ['ACCEPTED', 'REJECTED', 'WITHDRAWN'] as const) {
    expect(nextStep(status)).toBeNull();
  }
});

it('puts the latest stage first, dated or not', () => {
  expect(timelineOf(applicationDetail.stages).map((stage) => stage.id)).toEqual([
    'stage-2',
    'stage-1',
  ]);
});
