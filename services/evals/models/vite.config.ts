import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { defineConfig, type Plugin } from 'vite';

const modelsRoot = import.meta.dirname;

function latestResultsFile(): string | null {
  const explicit = process.env.MODELS_DATA_FILE;
  if (explicit) return resolve(explicit);
  const runsDir = resolve(modelsRoot, '../runs');
  if (!existsSync(runsDir)) return null;
  const runs = readdirSync(runsDir)
    .filter((name) => name.startsWith('models-'))
    .sort()
    .reverse();
  for (const run of runs) {
    const file = join(runsDir, run, 'results.json');
    if (existsSync(file)) return file;
  }
  return null;
}

function resultsPlugin(): Plugin {
  return {
    name: 'evals-models-results',
    configureServer(server) {
      server.middlewares.use('/results.json', (_request, response) => {
        const file = latestResultsFile();
        if (!file) {
          response.statusCode = 404;
          response.end('No model results found. Run `just evals models` first.');
          return;
        }
        response.setHeader('content-type', 'application/json; charset=utf-8');
        response.end(readFileSync(file));
      });
    },
  };
}

export default defineConfig({
  root: modelsRoot,
  base: './',
  esbuild: { jsx: 'automatic' },
  plugins: [resultsPlugin()],
  server: { port: 5178, strictPort: true },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: true,
  },
});
