import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { ModelsData } from '../lib/models';

const modelsAppRoot = fileURLToPath(new URL('../models/', import.meta.url));

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

type OutputAsset = { type: 'asset'; fileName: string; source: string | Uint8Array };
type OutputChunk = { type: 'chunk'; fileName: string; code: string; isEntry: boolean };
type OutputEntry = OutputAsset | OutputChunk;
type BuildOutput = { output: OutputEntry[] };

/** Serializes benchmark data so it cannot close the inline script tag in the report. */
export function modelsDataScript(data: ModelsData): string {
  return JSON.stringify(data)
    .replaceAll('<', '\\u003c')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');
}

function inlineReport(output: BuildOutput, data: ModelsData): string {
  const htmlEntry = output.output.find(
    (entry): entry is OutputAsset => entry.type === 'asset' && entry.fileName.endsWith('.html'),
  );
  if (!htmlEntry) throw new Error('Models app build did not emit an HTML entry.');

  let html = String(htmlEntry.source);
  for (const entry of output.output) {
    if (entry.type === 'asset' && entry.fileName.endsWith('.css')) {
      const link = new RegExp(`<link[^>]*href="[^"]*${escapeRegExp(entry.fileName)}"[^>]*>`);
      if (!link.test(html)) continue;
      const css = String(entry.source).replaceAll('</style', '<\\/style');
      html = html.replace(link, () => `<style>${css}</style>`);
    }
    if (entry.type === 'chunk' && entry.isEntry) {
      const script = new RegExp(
        `<script[^>]*src="[^"]*${escapeRegExp(entry.fileName)}"[^>]*></script>`,
      );
      if (!script.test(html)) continue;
      const code = entry.code.replaceAll('</script', '<\\/script');
      html = html.replace(script, () => `<script type="module">${code}</script>`);
    }
  }

  const moduleScript = '<script type="module">';
  if (!html.includes(moduleScript)) {
    throw new Error('Models app build left no module script to inline.');
  }
  const dataScript = `<script>window.__MODELS_DATA__ = ${modelsDataScript(data)};</script>`;
  return html.replace(moduleScript, () => `${dataScript}${moduleScript}`);
}

function isBuildOutput(value: unknown): value is BuildOutput {
  return (
    typeof value === 'object' && value !== null && 'output' in value && Array.isArray(value.output)
  );
}

/** Builds the React models app as one self-contained report.html with this run's data inline. */
export async function buildModelsReport(data: ModelsData, outDir: string): Promise<string> {
  const { build } = await import('vite');
  const directory = resolve(outDir);
  const result = await build({
    configFile: false,
    root: modelsAppRoot,
    base: './',
    logLevel: 'warn',
    esbuild: { jsx: 'automatic' },
    build: {
      write: false,
      cssCodeSplit: false,
      assetsInlineLimit: 0,
      sourcemap: false,
      reportCompressedSize: false,
    },
  });
  const outputs: BuildOutput[] = Array.isArray(result)
    ? result.filter(isBuildOutput)
    : isBuildOutput(result)
      ? [result]
      : [];
  const output = outputs.find((entry) => entry.output);
  if (!output) throw new Error('Models app build produced no output.');
  const file = `${directory}/report.html`;
  await writeFile(file, inlineReport(output, data));
  return file;
}
