import { runtimeSchema } from '@hominem/env/runtime';
import { z } from 'zod';

const blankAsUndefined = (value: unknown) => (value === '' ? undefined : value);

export const webSchema = runtimeSchema.extend({
  VITE_PUBLIC_API_URL: z.url(),
  HOMINEM_INTERNAL_API_URL: z.url(),
  PUBLIC_APP_URL: z.url(),
  VITE_CAREER_PDF_WORKER_URL: z.preprocess(blankAsUndefined, z.url().optional()),
  VITE_NEWRELIC_BROWSER_ACCOUNT_ID: z.preprocess(blankAsUndefined, z.string().optional()),
  VITE_NEWRELIC_BROWSER_APP_ID: z.preprocess(blankAsUndefined, z.string().optional()),
  VITE_NEWRELIC_BROWSER_KEY: z.preprocess(blankAsUndefined, z.string().optional()),
  VITE_GOOGLE_MAPS_API_KEY: z.preprocess(blankAsUndefined, z.string().optional()),
});
