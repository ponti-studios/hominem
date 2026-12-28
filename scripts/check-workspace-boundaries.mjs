#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const workspaceRoots = ['apps', 'packages', 'services'];
const appDirs = new Set(['apps/web', 'apps/omiro']);
const appForbiddenPackages = new Set([
  '@hominem/api',
  '@hominem/career-services',
  '@hominem/db',
  '@hominem/finance-services',
  '@hominem/queues',
  '@hominem/services',
  '@hominem/storage',
]);
const skipDirs = new Set([
  '.cache',
  '.expo',
  '.react-router',
  '.storybook',
  '.turbo',
  'android',
  'build',
  'coverage',
  'dist',
  'ios',
  'node_modules',
  'tests',
  '__tests__',
]);
const sourceExtensions = new Set(['.ts', '.tsx', '.mts', '.cts']);

function readWorkspaces() {
  const workspaces = [];
  for (const workspaceRoot of workspaceRoots) {
    const rootDir = path.join(root, workspaceRoot);
    if (!fs.existsSync(rootDir)) continue;
    for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const dir = path.join(rootDir, entry.name);
      const manifestPath = path.join(dir, 'package.json');
      if (!fs.existsSync(manifestPath)) continue;
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (typeof manifest.name !== 'string') continue;
      workspaces.push({
        dir: path.relative(root, dir),
        name: manifest.name,
        dependencies: manifest.dependencies ?? {},
        devDependencies: manifest.devDependencies ?? {},
        peerDependencies: manifest.peerDependencies ?? {},
      });
    }
  }
  return workspaces.sort((a, b) => b.name.length - a.name.length);
}

function sourceFiles(dir) {
  const files = [];
  for (const entry of fs
    .readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.isDirectory()) {
      if (entry.name.startsWith('.') || skipDirs.has(entry.name)) continue;
      files.push(...sourceFiles(path.join(dir, entry.name)));
      continue;
    }
    if (!entry.isFile()) continue;
    if (entry.name.endsWith('.d.ts')) continue;
    if (/\.(test|spec|stories)\.(ts|tsx|mts|cts)$/.test(entry.name)) continue;
    if (!sourceExtensions.has(path.extname(entry.name))) continue;
    files.push(path.join(dir, entry.name));
  }
  return files;
}

function workspacePackageForSpecifier(specifier, workspaces) {
  return workspaces.find(
    (workspace) => specifier === workspace.name || specifier.startsWith(`${workspace.name}/`),
  );
}

function blankComments(source) {
  let result = '';
  let state = 'code';
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    const next = source[index + 1];
    if (state === 'line-comment') {
      if (char === '\n') {
        state = 'code';
        result += '\n';
      } else {
        result += ' ';
      }
      continue;
    }
    if (state === 'block-comment') {
      if (char === '*' && next === '/') {
        result += '  ';
        index += 1;
        state = 'code';
      } else {
        result += char === '\n' ? '\n' : ' ';
      }
      continue;
    }
    if (state === 'single-quote' || state === 'double-quote' || state === 'template') {
      result += char;
      if (char === '\\') {
        index += 1;
        if (index < source.length) result += source[index];
      } else if (
        (state === 'single-quote' && char === "'") ||
        (state === 'double-quote' && char === '"') ||
        (state === 'template' && char === '`')
      ) {
        state = 'code';
      }
      continue;
    }
    if (char === '/' && next === '/') {
      state = 'line-comment';
      result += '  ';
      index += 1;
    } else if (char === '/' && next === '*') {
      state = 'block-comment';
      result += '  ';
      index += 1;
    } else {
      if (char === "'") state = 'single-quote';
      else if (char === '"') state = 'double-quote';
      else if (char === '`') state = 'template';
      result += char;
    }
  }
  return result;
}

function clauseIsTypeOnly(kind, typeKeyword, clause) {
  if (typeKeyword) return true;
  const trimmed = clause.trim();
  if (kind === 'import' && /^\{[\s\S]*\}$/.test(trimmed)) {
    const specifiers = trimmed
      .slice(1, -1)
      .split(',')
      .map((specifier) => specifier.trim())
      .filter(Boolean);
    return specifiers.length > 0 && specifiers.every((specifier) => /^type\s+/.test(specifier));
  }
  if (kind === 'export' && /^\{[\s\S]*\}$/.test(trimmed)) {
    const specifiers = trimmed
      .slice(1, -1)
      .split(',')
      .map((specifier) => specifier.trim())
      .filter(Boolean);
    return specifiers.length > 0 && specifiers.every((specifier) => /^type\s+/.test(specifier));
  }
  return false;
}

function extractImports(source) {
  const code = blankComments(source);
  const imports = [];
  const fromPattern = /\b(import|export)\s+(type\s+)?([^;]*?)\s+from\s+['"]([^'"]+)['"]/g;
  let match;
  while ((match = fromPattern.exec(code))) {
    const kind = match[1];
    if (kind === 'import' && match[3].trimStart().startsWith('(')) continue;
    imports.push({
      specifier: match[4],
      typeOnly: clauseIsTypeOnly(kind, Boolean(match[2]), match[3]),
      line: code.slice(0, match.index).split('\n').length,
    });
  }
  const sideEffectPattern = /\bimport\s+['"]([^'"]+)['"]/g;
  while ((match = sideEffectPattern.exec(code))) {
    imports.push({
      specifier: match[1],
      typeOnly: false,
      line: code.slice(0, match.index).split('\n').length,
    });
  }
  const dynamicPattern = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  while ((match = dynamicPattern.exec(code))) {
    imports.push({
      specifier: match[1],
      typeOnly: false,
      line: code.slice(0, match.index).split('\n').length,
    });
  }
  return imports;
}

function inspectFile(filePath, consumer, workspaces) {
  const relativePath = path.relative(root, filePath);
  const violations = [];
  for (const imported of extractImports(fs.readFileSync(filePath, 'utf8'))) {
    const target = workspacePackageForSpecifier(imported.specifier, workspaces);
    if (!target || target.name === consumer.name) continue;
    if (appDirs.has(consumer.dir) && appForbiddenPackages.has(target.name)) {
      violations.push(
        `${relativePath}:${imported.line} app boundary: ${consumer.dir} must not import server package ${target.name}`,
      );
    }
    if (
      appDirs.has(consumer.dir) &&
      target.name === '@hominem/telemetry' &&
      imported.specifier !== '@hominem/telemetry'
    ) {
      violations.push(
        `${relativePath}:${imported.line} app boundary: ${consumer.dir} may import only the client-safe @hominem/telemetry root, not ${imported.specifier}`,
      );
    }
    if (!imported.typeOnly) {
      const declared =
        target.name in consumer.dependencies || target.name in consumer.peerDependencies;
      if (!declared) {
        const devOnly = target.name in consumer.devDependencies;
        violations.push(
          `${relativePath}:${imported.line} ${consumer.name} imports ${target.name} at runtime${devOnly ? ' but declares it only in devDependencies' : ' without declaring it in dependencies'}`,
        );
      }
    }
    if (
      (relativePath.startsWith('services/api/src/rpc/routes/') ||
        relativePath.startsWith('services/api/src/routes/') ||
        relativePath.startsWith('services/api/src/messaging/')) &&
      target.name === '@hominem/db'
    ) {
      violations.push(
        `${relativePath}:${imported.line} api boundary: HTTP and messaging handlers must call application services instead of importing @hominem/db`,
      );
    }
  }
  return violations;
}

const workspaces = readWorkspaces();
const violations = [];
let fileCount = 0;

for (const workspace of [...workspaces].sort((a, b) => a.dir.localeCompare(b.dir))) {
  for (const filePath of sourceFiles(path.join(root, workspace.dir))) {
    violations.push(...inspectFile(filePath, workspace, workspaces));
    fileCount += 1;
  }
}

if (violations.length > 0) {
  console.error('Workspace boundary violations:\n');
  for (const violation of violations) console.error(`  - ${violation}`);
  process.exit(1);
}

console.log(`workspace boundaries ok (${workspaces.length} packages, ${fileCount} source files)`);
