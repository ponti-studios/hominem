import { z } from 'zod';

const APP_ENVIRONMENTS = ['development', 'e2e', 'production'] as const;

const appEnvironmentSchema = z.enum(APP_ENVIRONMENTS);

const omiroEnvironmentSchema = z.object({
  EXPO_PUBLIC_API_BASE_URL: z
    .string({ error: 'Missing EXPO_PUBLIC_API_BASE_URL.' })
    .trim()
    .min(1, 'Missing EXPO_PUBLIC_API_BASE_URL.')
    .url('EXPO_PUBLIC_API_BASE_URL must be a valid URL.'),
});

export function parseAppEnvironment(value: string | undefined) {
  return appEnvironmentSchema.parse(value ?? 'development');
}

export function parseOmiroEnvironment(source: Partial<z.input<typeof omiroEnvironmentSchema>>) {
  return omiroEnvironmentSchema.parse(source);
}

export const env = parseOmiroEnvironment({
  EXPO_PUBLIC_API_BASE_URL: process.env.EXPO_PUBLIC_API_BASE_URL,
});
