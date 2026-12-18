#!/usr/bin/env node

const EXPECTED = {
  bundleIdentifier: 'com.pontistudios.hakumi',
  name: 'Omiro',
  appEnvironment: 'production',
};

import { execFileSync } from 'node:child_process';

function resolveConfig() {
  const raw = execFileSync('npx', ['expo', 'config', '--json'], {
    cwd: new URL('..', import.meta.url).pathname,
    encoding: 'utf8',
  });
  return JSON.parse(raw);
}

function main() {
  const config = resolveConfig();
  const actual = {
    bundleIdentifier: config.ios?.bundleIdentifier,
    name: config.name,
    appEnvironment: config.extra?.appEnvironment,
  };

  const mismatches = Object.entries(EXPECTED).filter(([key, value]) => actual[key] !== value);

  if (mismatches.length > 0) {
    console.error('Release identity check failed. Refusing to build/submit for the App Store.');
    console.error();
    for (const [key, expected] of mismatches) {
      console.error(`  ${key}: expected "${expected}", got "${actual[key]}"`);
    }
    console.error();
    console.error(
      'This usually means APP_ENV resolved to something other than "production" ' +
        '(check for a stray .env.*.local file, or run this from CI instead of locally).',
    );
    process.exit(1);
  }

  console.log('Release identity check passed:', actual);
}

main();
