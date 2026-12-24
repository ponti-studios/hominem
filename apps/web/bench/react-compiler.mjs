/**
 * Controlled A/B benchmark for the Oxc React Compiler.
 *
 * Builds the same synthetic ledger screen from real app components twice:
 * production build with and without the compiler. Then measures synchronous
 * update cost in headless Chromium (and React Profiler actualDuration using
 * react-dom/profiling).
 *
 * Usage:
 *   node bench/react-compiler.mjs
 *   node bench/react-compiler.mjs --rows=600 --iterations=300 --trials=9
 */
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';
import { transform } from 'oxc-transform-react';
import { build } from 'vite';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(scriptDir, '..');
const appDir = path.join(webDir, 'app');

const numberArg = (name, fallback) => {
  const prefix = `--${name}=`;
  const raw = process.argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`--${name} must be a positive number`);
  }
  return Math.floor(value);
};

const rows = numberArg('rows', 400);
const iterations = numberArg('iterations', 200);
const trials = numberArg('trials', 7);
const warmup = 50;

const harnessHtml = `<!doctype html>
<html>
  <head><meta charset="utf-8" /></head>
  <body>
    <div id="root"></div>
    <script type="module" src="/main.tsx"></script>
  </body>
</html>`;

function harnessMain({ profiler }) {
  const imports = profiler
    ? `import { Profiler, useState } from 'react';
import { createRoot, flushSync } from 'react-dom/profiling';`
    : `import { useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';`;

  const content = `const content = scenario === 'live' ? <LedgerLive tick={tick} /> : <LedgerSelect selected={selected} />;`;
  const wrapped = profiler
    ? `return (
    <Profiler
      id={scenario}
      onRender={(_id, _phase, actualDuration, baseDuration) => {
        window.__profilerDurations.push({ actualDuration, baseDuration });
      }}
    >
      {content}
    </Profiler>
  );`
    : `return content;`;

  return `
${imports}

import { CardHeader } from '../../app/components/design/card-header';
import { ChartCard } from '../../app/components/design/chart-card';
import { ListItems } from '../../app/components/design/lists';
import { PageHeader } from '../../app/components/design/page-header';
import { StatusLabel } from '../../app/components/design/status-label';
import { Transaction } from '../../app/components/design/transaction';

const ROWS = Array.from({ length: ${rows} }, (_, i) => ({
  id: 'tx-' + i,
  description: 'Transaction ' + (i + 1),
  date: 'Dec ' + ((i % 28) + 1),
  account: 'Checking',
  category: ['Groceries', 'Rent', 'Travel', 'Income'][i % 4],
  amount: '$' + (((i * 37) % 900) + 10).toFixed(2),
}));

const CHART_BARS = [42, 68, 56, 84, 73, 92];
const noop = () => {};

let tickSetter;
let selectedSetter;

function LedgerLive({ tick }) {
  return (
    <main>
      <PageHeader
        title="Spending"
        description="All accounts"
        figure="$12,480.20"
        badges={<StatusLabel tone="ok">Synced {tick}</StatusLabel>}
      />
      <ChartCard title="Monthly spend" subtitle="Last 6 months" state="ready">
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: '100%' }}>
          {CHART_BARS.map((value, index) => (
            <div key={index} style={{ flex: 1, height: value + '%' }} />
          ))}
        </div>
      </ChartCard>
      <section>
        <CardHeader title="Recent transactions" />
        <ListItems ariaLabel="Transactions">
          {ROWS.map((row) => (
            <Transaction
              key={row.id}
              description={row.description}
              date={row.date}
              account={row.account}
              category={row.category}
              amount={row.amount}
            />
          ))}
        </ListItems>
      </section>
    </main>
  );
}

function LedgerSelect({ selected }) {
  return (
    <main>
      <PageHeader
        title="Spending"
        description="All accounts"
        figure="$12,480.20"
        badges={<StatusLabel tone="ok">Selected {selected + 1}</StatusLabel>}
      />
      <ChartCard title="Monthly spend" subtitle="Last 6 months" state="ready">
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: '100%' }}>
          {CHART_BARS.map((value, index) => (
            <div key={index} style={{ flex: 1, height: value + '%' }} />
          ))}
        </div>
      </ChartCard>
      <section>
        <CardHeader title="Recent transactions" />
        <ListItems ariaLabel="Transactions">
          {ROWS.map((row, index) => (
            <Transaction
              key={row.id}
              description={row.description}
              date={row.date}
              account={row.account}
              category={row.category}
              amount={row.amount}
              selected={selected === index}
              onSelect={noop}
            />
          ))}
        </ListItems>
      </section>
    </main>
  );
}

function App({ scenario }) {
  const [tick, setTick] = useState(0);
  const [selected, setSelected] = useState(0);
  tickSetter = setTick;
  selectedSetter = setSelected;
  ${content}
  ${wrapped}
}

let root;
let scenario = 'live';

function mount(nextScenario) {
  scenario = nextScenario;
  if (root) root.unmount();
  const container = document.getElementById('root');
  container.innerHTML = '';
  root = createRoot(container);
  flushSync(() => root.render(<App scenario={scenario} />));
}

function runUpdates(count) {
  const durations = [];
  window.__profilerDurations = [];
  for (let i = 0; i < ${warmup}; i++) {
    if (scenario === 'live') flushSync(() => tickSetter((value) => value + 1));
    else flushSync(() => selectedSetter((value) => (value + 1) % ROWS.length));
  }
  window.__profilerDurations = [];
  for (let i = 0; i < count; i++) {
    const start = performance.now();
    if (scenario === 'live') flushSync(() => tickSetter((value) => value + 1));
    else flushSync(() => selectedSetter((value) => (value + 1) % ROWS.length));
    durations.push(performance.now() - start);
  }
  return { durations, profilerDurations: window.__profilerDurations };
}

window.__profilerDurations = [];
window.__bench = { mount, runUpdates };
mount('live');
`;
}

function compilerPlugin(dir) {
  const candidate = /forwardRef|memo|\b(?:[A-Z]|use[A-Z0-9])/;
  return {
    name: 'bench:oxc-react-compiler',
    enforce: 'pre',
    async transform(code, id) {
      if (this.environment?.config.consumer !== 'client') return null;
      const filepath = id.split('?')[0];
      if (!filepath.startsWith(`${dir}${path.sep}`)) return null;
      if (!/\.[jt]sx?$/.test(filepath) || filepath.endsWith('.d.ts')) return null;
      if (!candidate.test(code)) return null;
      const result = await transform(filepath, code, {
        jsx: 'preserve',
        sourcemap: false,
        reactCompiler: { target: '19' },
      });
      if (result.fatal) {
        throw new Error(result.errors.map((error) => error.message).join('\n\n'));
      }
      return { code: result.code, map: result.map };
    },
  };
}

function stats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const percentile = (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return {
    count: values.length,
    mean,
    median: percentile(0.5),
    p10: percentile(0.1),
    p90: percentile(0.9),
    max: sorted[sorted.length - 1],
  };
}

async function buildHarness(workDir, { compiled, profiler }) {
  const name = `${profiler ? 'profiling' : 'production'}-${compiled ? 'compiled' : 'plain'}`;
  const root = path.join(workDir, name);
  await mkdir(root, { recursive: true });
  await writeFile(path.join(root, 'index.html'), harnessHtml);
  await writeFile(path.join(root, 'main.tsx'), harnessMain({ profiler }));

  await build({
    root,
    mode: 'production',
    configFile: false,
    logLevel: 'error',
    publicDir: false,
    oxc: { jsx: { runtime: 'automatic' } },
    resolve: {
      alias: { '~': appDir },
      dedupe: ['react', 'react-dom'],
    },
    plugins: compiled ? [compilerPlugin(root), compilerPlugin(appDir)] : [],
    build: {
      outDir: path.join(root, 'dist'),
      emptyOutDir: true,
      target: 'es2022',
      minify: true,
    },
  });

  return path.join(root, 'dist');
}

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

async function serveDist(distDir) {
  const server = createServer(async (request, response) => {
    try {
      const urlPath = (request.url ?? '/').split('?')[0];
      const filePath = path.join(distDir, urlPath === '/' ? 'index.html' : urlPath);
      const body = await readFile(filePath);
      response.writeHead(200, {
        'content-type': mimeTypes[path.extname(filePath)] ?? 'application/octet-stream',
      });
      response.end(body);
    } catch {
      response.writeHead(404);
      response.end('not found');
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  return {
    url: `http://127.0.0.1:${address.port}/`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function runScenario(browser, url, scenario) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(url);
  await page.waitForFunction(() => Boolean(window.__bench));
  await page.evaluate((name) => window.__bench.mount(name), scenario);

  const wall = [];
  const profilerDurations = [];
  for (let trial = 0; trial < trials; trial++) {
    const result = await page.evaluate((count) => window.__bench.runUpdates(count), iterations);
    wall.push(...result.durations);
    profilerDurations.push(...result.profilerDurations.map((entry) => entry.actualDuration));
  }
  await page.close();

  if (errors.length > 0) throw new Error(`Benchmark page errors: ${errors.join('\n')}`);

  return {
    wall: stats(wall),
    profiler: profilerDurations.length > 0 ? stats(profilerDurations) : null,
  };
}

function change(plain, compiled) {
  return `${(((compiled - plain) / plain) * 100).toFixed(1)}%`;
}

const workDir = await mkdtemp(path.join(webDir, '.bench-react-compiler-'));
try {
  const builds = {
    production: {
      plain: await buildHarness(workDir, { compiled: false, profiler: false }),
      compiled: await buildHarness(workDir, { compiled: true, profiler: false }),
    },
    profiling: {
      plain: await buildHarness(workDir, { compiled: false, profiler: true }),
      compiled: await buildHarness(workDir, { compiled: true, profiler: true }),
    },
  };

  const browser = await chromium.launch({ headless: true });
  try {
    const scenarios = ['live', 'select'];
    const results = {};
    for (const infrastructure of ['production', 'profiling']) {
      const plainServer = await serveDist(builds[infrastructure].plain);
      const compiledServer = await serveDist(builds[infrastructure].compiled);
      try {
        results[infrastructure] = {};
        for (const scenario of scenarios) {
          results[infrastructure][scenario] = {
            plain: await runScenario(browser, plainServer.url, scenario),
            compiled: await runScenario(browser, compiledServer.url, scenario),
          };
        }
      } finally {
        await plainServer.close();
        await compiledServer.close();
      }
    }

    console.log(
      `Oxc React Compiler benchmark — ${rows} transaction rows, ${iterations} updates x ${trials} trials, headless Chromium`,
    );
    console.log('\nProduction build wall time (ms per synchronous update):');
    for (const scenario of scenarios) {
      const { plain, compiled } = results.production[scenario];
      console.log(
        `  ${scenario.padEnd(6)} plain mean=${plain.wall.mean.toFixed(3)} p90=${plain.wall.p90.toFixed(3)} | compiled mean=${compiled.wall.mean.toFixed(3)} p90=${compiled.wall.p90.toFixed(3)} | delta=${change(plain.wall.mean, compiled.wall.mean)}`,
      );
    }
    console.log('\nReact Profiler actualDuration (ms per commit, profiling build):');
    for (const scenario of scenarios) {
      const { plain, compiled } = results.profiling[scenario];
      console.log(
        `  ${scenario.padEnd(6)} plain mean=${plain.profiler.mean.toFixed(3)} p90=${plain.profiler.p90.toFixed(3)} | compiled mean=${compiled.profiler.mean.toFixed(3)} p90=${compiled.profiler.p90.toFixed(3)} | delta=${change(plain.profiler.mean, compiled.profiler.mean)}`,
      );
    }
  } finally {
    await browser.close();
  }
} finally {
  await rm(workDir, { recursive: true, force: true });
}
