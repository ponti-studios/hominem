import { isObject } from '@hominem/utils';
import { z } from 'zod';

type EnvSource = Record<string, string | boolean | undefined>;

function isEnvSource(value: unknown): value is EnvSource {
  return (
    isObject(value) &&
    Object.values(value).every(
      (item) => typeof item === 'string' || typeof item === 'boolean' || item === undefined,
    )
  );
}

export class EnvValidationError extends Error {
  constructor(
    message: string,
    public readonly context: string,
    public readonly issues?: Array<{ path: string; message: string }>,
  ) {
    super(message);
    this.name = 'EnvValidationError';
  }
}

function parseEnv<T extends z.ZodObject<z.ZodRawShape>>(
  schema: T,
  source: EnvSource,
  ctx: string,
): z.infer<T> {
  try {
    return schema.parse(source);
  } catch (err) {
    if (err instanceof z.ZodError) {
      const issues = err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
      throw new EnvValidationError(
        `[${ctx}] validation failed:\n${issues.map((i) => `  ${i.path}: ${i.message}`).join('\n')}`,
        ctx,
        issues,
      );
    }
    throw new EnvValidationError(
      `[${ctx}] ${err instanceof Error ? err.message : String(err)}`,
      ctx,
    );
  }
}

export function createClientEnv<T extends z.ZodObject<z.ZodRawShape>>(
  schema: T,
  context = 'clientEnv',
): z.infer<T> {
  if (typeof Reflect.get(globalThis, 'window') === 'undefined') {
    throw new EnvValidationError(
      'createClientEnv can only be used in browser context. Use createServerEnv for server-side code.',
      context,
    );
  }

  // Vite only inlines literal import.meta.env accesses; keep this expression literal.
  const source: unknown = import.meta.env;
  return parseEnv(schema, isEnvSource(source) ? source : {}, context);
}

export function createServerEnv<T extends z.ZodObject<z.ZodRawShape>>(
  schema: T,
  context = 'serverEnv',
): z.infer<T> {
  const proc = Reflect.get(globalThis, 'process');
  const candidateSource = isObject(proc) ? Reflect.get(proc, 'env') : undefined;
  const source = isEnvSource(candidateSource) ? candidateSource : {};

  if (typeof proc === 'undefined') {
    throw new EnvValidationError(
      'createServerEnv can only be used in Node.js context. Use createClientEnv for browser code.',
      context,
    );
  }

  return parseEnv(schema, source, context);
}

export { aiSchema } from './ai';
export type { AiEnv } from './ai';
export { databaseSchema } from './database';
export type { DatabaseEnv } from './database';
export { emailSchema } from './email';
export type { EmailEnv } from './email';
export { redisSchema } from './redis';
export type { RedisEnv } from './redis';
export { runtimeSchema } from './runtime';
export type { RuntimeEnv } from './runtime';
export { storageSchema } from './storage';
export type { StorageEnv } from './storage';
export { BRAND } from './brand';
export type { Brand } from './brand';
