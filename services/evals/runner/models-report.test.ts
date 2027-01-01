import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import type { ModelsData } from '../lib/models';
import { buildModelsReport } from './models-report';

const dirs: string[] = [];

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('models report build', () => {
  it('writes one self-contained report.html with the benchmark data embedded', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'models-report-'));
    dirs.push(dir);
    const data: ModelsData = {
      judgeModel: 'judge',
      trials: 1,
      results: [],
      questions: [{ name: 'q', input: '</script><b>', criteria: [], answers: [] }],
    };

    const file = await buildModelsReport(data, dir);

    expect(file).toBe(`${dir}/report.html`);
    expect(await readdir(dir)).toEqual(['report.html']);
    const html = await readFile(file, 'utf8');
    expect(html).toContain('window.__MODELS_DATA__');
    expect(html).not.toContain('</script><b>');
    expect(html).not.toMatch(/<script[^>]+src=/);
    expect(html).not.toMatch(/<link[^>]+rel="stylesheet" href="\.\/assets/);
  });
});
