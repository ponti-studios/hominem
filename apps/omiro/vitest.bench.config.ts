import { defineConfig, mergeConfig } from 'vitest/config';

import base from './vitest.config';

const config = mergeConfig(base, defineConfig({}));
config.test!.include = ['bench/**/*.bench.ts'];

export default config;
