import { randomUUID } from 'node:crypto';

import { afterEach, describe, expect, it } from 'vitest';

import { authDb, db } from '../../db';
import { FinanceRulingRepository } from './ruling.repository';

describe('FinanceRulingRepository', () => {
  const users: string[] = [];

  afterEach(async () => {
    for (const id of users.splice(0))
      await authDb.deleteFrom('user').where('id', '=', id).execute();
  });

  it('keeps rulebooks owner-scoped and returns the latest', async () => {
    const owner = randomUUID();
    const other = randomUUID();
    users.push(owner, other);
    for (const id of users) {
      await authDb
        .insertInto('user')
        .values({ id, name: 'Rulings test', email: `${id}@example.com` })
        .execute();
    }
    await FinanceRulingRepository.saveReferenceRulebook(db, owner, 'reference-v1', {
      categories: ['Food'],
      tags: ['Coffee'],
    });
    expect(await FinanceRulingRepository.latestRulebook(db, owner)).toMatchObject({
      fingerprint: 'reference-v1',
      contents: { categories: ['Food'], tags: ['Coffee'] },
    });
    expect(await FinanceRulingRepository.latestRulebook(db, other)).toBeNull();
    await FinanceRulingRepository.saveLiveRulebook(db, owner, 'live-v1', {
      categories: ['Food'],
      tags: ['Coffee'],
      merchantRules: [{ merchant: 'Coffee House', category: 'Food', tags: ['Coffee'] }],
      categoryRules: [],
      tagRules: [],
      coffeePatterns: [],
    });
    expect(await FinanceRulingRepository.latestRulebook(db, owner)).toMatchObject({
      fingerprint: 'live-v1',
      contents: { merchantRules: [{ merchant: 'Coffee House' }] },
    });
  });
});
