import { describe, expect, it } from 'vitest';

import { financeTopMerchantsQuerySchema } from '../schemas/finance.schema';
import { isUuid } from './finance.service';

// The finance tables default their ids to uuidv7(), so a v7 id has to count as an id.
const UUID_V7 = '01a0c3f2-7b1e-7c4d-9f21-3a6b8c0d1e2f';

describe('finance ids', () => {
  it('accepts database-generated uuidv7 ids', () => {
    expect(isUuid(UUID_V7)).toBe(true);
    expect(financeTopMerchantsQuerySchema.parse({ account: UUID_V7 }).accountId).toBe(UUID_V7);
  });

  it('still drops non-id account sentinels', () => {
    expect(isUuid('all')).toBe(false);
    expect(financeTopMerchantsQuerySchema.parse({ account: 'all' }).accountId).toBeUndefined();
  });
});
