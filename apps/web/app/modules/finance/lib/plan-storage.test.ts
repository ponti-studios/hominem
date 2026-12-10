import { describe, expect, it } from 'vitest';

import { clearPlan, loadPlan, savePlan } from './plan-storage';

function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
  };
}

const rent = {
  id: 'a',
  name: 'Rent',
  amount: -1850,
  date: '2027-01-01',
  repeat: 'monthly',
} as const;

describe('saved plan', () => {
  it('comes back as it was saved', () => {
    const storage = memory();
    savePlan(storage, { items: [rent], cash: '1150', reserve: '500' });
    expect(loadPlan(storage)).toEqual({ items: [rent], cash: '1150', reserve: '500' });
  });

  it('is null when nothing was saved, and after clearing', () => {
    const storage = memory();
    expect(loadPlan(storage)).toBeNull();
    savePlan(storage, { items: [rent] });
    clearPlan(storage);
    expect(loadPlan(storage)).toBeNull();
  });

  it('drops rows that are not rows and keeps the rest', () => {
    const storage = memory();
    storage.setItem(
      'hominem:finance:planner:v1',
      JSON.stringify({
        items: [rent, { id: 'b', name: 'Bad', amount: 'x', date: '2027-01-01', repeat: 'once' }, 7],
      }),
    );
    expect(loadPlan(storage)).toEqual({ items: [rent] });
  });

  it('shrugs off corruption', () => {
    const storage = memory();
    storage.setItem('hominem:finance:planner:v1', '{not json');
    expect(loadPlan(storage)).toBeNull();
    storage.setItem('hominem:finance:planner:v1', JSON.stringify({ items: 'nope' }));
    expect(loadPlan(storage)).toBeNull();
  });

  it('survives storage that refuses to write', () => {
    expect(() =>
      savePlan(
        {
          setItem: () => {
            throw new Error('full');
          },
        },
        { items: [rent] },
      ),
    ).not.toThrow();
  });
});
