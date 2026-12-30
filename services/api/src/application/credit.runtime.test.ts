import { describe, expect, it, vi } from 'vitest';

const env = vi.hoisted(() => ({
  CREDIT_MODE: 'test',
  CREDIT_TESTERS: 'listed@work.com,team.com',
  CREDIT_USD_PER_POUND: 1.28,
  CREDIT_GRANT_PENCE: 100,
  CREDIT_GRANTS_PER_DAY: 50,
}));

vi.mock('../env', () => ({ env }));

import { personInCreditMode } from './credit.runtime';

describe('personInCreditMode', () => {
  it('lets in listed testers and domains while testing', () => {
    env.CREDIT_MODE = 'test';
    expect(personInCreditMode({ email: 'listed@work.com' })).toBe(true);
    expect(personInCreditMode({ email: 'anyone@team.com' })).toBe(true);
    expect(personInCreditMode({ email: 'other@else.com' })).toBe(false);
  });

  it('is nobody when off and everybody when live', () => {
    env.CREDIT_MODE = 'off';
    expect(personInCreditMode({ email: 'listed@work.com' })).toBe(false);
    env.CREDIT_MODE = 'live';
    expect(personInCreditMode({ email: 'other@else.com' })).toBe(true);
  });
});
