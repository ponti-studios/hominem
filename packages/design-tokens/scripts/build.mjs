#!/usr/bin/env node
// One token source, every surface that needs it. The values live in `tokens/*.tokens.json` and
// nowhere else; this script writes them into each consumer's own language, and `--check` fails CI
// when a generated file drifts from the source. Change the JSON, run `pnpm tokens:build`, commit.
//
// Consumers today: the app's auth palette (TypeScript), the hosted login's CSS variables, and a
// Swift palette for native clients (hominem-swift). Adding a surface means adding an emitter, never
// another copy of the values.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const tokensDir = join(root, 'packages/design-tokens/tokens');

const BANNER = 'Generated from packages/design-tokens/tokens by `pnpm tokens:build`. Do not edit.';

function readTokens(file) {
  const document = JSON.parse(readFileSync(join(tokensDir, file), 'utf8'));
  return Object.fromEntries(
    Object.entries(document)
      .filter(([key]) => !key.startsWith('$'))
      .sort(([a], [b]) => a.localeCompare(b)),
  );
}

function colorValue(token) {
  if (token.$type !== 'color') throw new Error(`expected a color, got ${token.$type}`);
  return token.$value;
}

function dimensionValue(token) {
  if (token.$type !== 'dimension') throw new Error(`expected a dimension, got ${token.$type}`);
  return token.$value;
}

const camel = (name) => name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());

function typeScript(light, dark, foundations) {
  const radius = dimensionValue(foundations.radius);
  const block = (colors) =>
    Object.entries(colors)
      .map(([name, token]) => `    ${camel(name)}: '${colorValue(token)}',`)
      .join('\n');

  return `// ${BANNER}
export const AUTH_RADIUS = ${radius.value};

export const authPalette = {
  light: {
${block(light)}
  },
  dark: {
${block(dark)}
  },
} as const;
`;
}

function css(light, dark, foundations) {
  const radius = dimensionValue(foundations.radius);
  const block = (colors, indent = '  ') =>
    Object.entries(colors)
      .map(([name, token]) => `${indent}--auth-${name}: ${colorValue(token).toLowerCase()};`)
      .join('\n');

  return `/* ${BANNER} */
:root {
${block(light)}
  --auth-radius: ${radius.value}${radius.unit};
}

@media (prefers-color-scheme: dark) {
  :root {
${block(dark, '    ')}
  }
}
`;
}

function swift(light, dark, foundations) {
  const radius = dimensionValue(foundations.radius);
  const block = (colors) =>
    Object.entries(colors)
      .map(
        ([name, token]) =>
          `    public static let ${camel(name)} = Color(pontiHex: 0x${colorValue(token)
            .replace('#', '')
            .toUpperCase()})`,
      )
      .join('\n');

  return `// ${BANNER}
import SwiftUI

public enum PontiAuthTokens {
  public static let radius: CGFloat = ${radius.value}

  public enum Light {
${block(light)}
  }

  public enum Dark {
${block(dark)}
  }
}

private extension Color {
  init(pontiHex: UInt32) {
    self.init(
      .sRGB,
      red: Double((pontiHex >> 16) & 0xFF) / 255,
      green: Double((pontiHex >> 8) & 0xFF) / 255,
      blue: Double(pontiHex & 0xFF) / 255,
      opacity: 1
    )
  }
}
`;
}

const light = readTokens('auth.light.tokens.json');
const dark = readTokens('auth.dark.tokens.json');
const foundations = readTokens('foundations.tokens.json');

const outputs = [
  {
    path: join(root, 'apps/omiro/components/auth/palette.generated.ts'),
    contents: typeScript(light, dark, foundations),
  },
  {
    path: join(root, 'services/api/src/routes/login/app/auth-tokens.generated.css'),
    contents: css(light, dark, foundations),
  },
  {
    path: join(root, 'packages/design-tokens/swift/AuthTokens.swift'),
    contents: swift(light, dark, foundations),
  },
];

const check = process.argv.includes('--check');
const drifted = [];

for (const output of outputs) {
  if (check) {
    let current = '';
    try {
      current = readFileSync(output.path, 'utf8');
    } catch {
      // A missing generated file is drift too.
    }
    if (current !== output.contents) drifted.push(output.path);
    continue;
  }
  mkdirSync(dirname(output.path), { recursive: true });
  writeFileSync(output.path, output.contents);
}

if (check && drifted.length > 0) {
  console.error('Generated tokens are stale:');
  for (const path of drifted) console.error(`  ${path.replace(root + '/', '')}`);
  console.error('Run `pnpm tokens:build` and commit the result.');
  process.exit(1);
}

if (!check) console.log(`Wrote ${outputs.length} token artifacts.`);
