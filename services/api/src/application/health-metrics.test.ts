import { describe, expect, it } from 'vitest';

import { summarizeDays, toSleepSession } from './health-metrics';

describe('health metrics', () => {
  it('adds up a day of samples and lists the newest day first', () => {
    const days = summarizeDays([
      { startsAt: '2026-01-01 08:00:00+00', metrics: { steps: 100 }, source: 'watch' },
      { startsAt: '2026-01-01 09:00:00+00', metrics: { steps: 50, distanceM: 20 }, source: null },
      { startsAt: '2026-01-02 08:00:00+00', metrics: null, source: null },
    ]);

    expect(days.map((day) => day.date)).toEqual(['2026-01-02', '2026-01-01']);
    expect(days[0]?.steps).toBeNull();
    expect(days[1]).toMatchObject({ steps: 150, distanceM: 20, source: 'watch' });
  });

  it('leaves total sleep empty when no stage was recorded', () => {
    const session = toSleepSession({
      id: '1',
      startsAt: '2026-01-01 00:00:00+00',
      endsAt: '2026-01-01 08:00:00+00',
      metrics: {},
      source: null,
    });

    expect(session.totalSleepS).toBeNull();
  });
});
