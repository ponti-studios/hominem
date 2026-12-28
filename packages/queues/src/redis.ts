import { createServerEnv } from '@hominem/env';
import { redisSchema } from '@hominem/env/redis';
import Redis from 'ioredis';

const { REDIS_URL } = createServerEnv(redisSchema, 'queues');

export const redis = new Redis(REDIS_URL, {
  maxRetriesPerRequest: null,
  family: 0,
});
