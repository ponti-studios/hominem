import { Flags } from '@oclif/core';

export const syncFlags = {
  from: Flags.string({
    description:
      'First date to sync (YYYY-MM-DD, default 14 days before the last synced transaction, or 364 days back on a first run)',
  }),
  until: Flags.string({ description: 'Last date to sync (YYYY-MM-DD, default today in UTC)' }),
  'dry-run': Flags.boolean({ description: 'Show what would change without saving it' }),
};
