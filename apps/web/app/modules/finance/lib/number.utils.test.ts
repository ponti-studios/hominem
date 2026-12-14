import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { formatCurrency } from './number.utils';

const APP = join(process.cwd(), 'app');
const financeFiles = ['modules/finance', 'routes/finance'].flatMap((folder) =>
  readdirSync(join(APP, folder), { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/.test(file) && !file.includes('.test.'))
    .map((file) => join(folder, file)),
);

describe('finance money formatting', () => {
  it('uses the currency it is given', () => {
    expect(formatCurrency(1200, 'GBP')).toBe('£1,200.00');
  });

  it('never reaches past this wrapper to the formatter that assumes dollars', () => {
    const offenders = financeFiles
      .filter((file) => file !== 'modules/finance/lib/number.utils.ts')
      .filter((file) =>
        /formatCurrency[^;]*from '@hominem\/utils/.test(readFileSync(join(APP, file), 'utf8')),
      );

    expect(offenders).toEqual([]);
  });
});
