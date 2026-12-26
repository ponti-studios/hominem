import { evaluate } from 'promptfoo';

import { judgeModel, targetModel } from '../lib/golden';
import type { Suite } from '../lib/suite';
import { summarize, toCases, type RawResult } from './normalize';
import type { SuiteRecord } from './types';

export const testsOf = (suite: Suite) => suite.config.tests as Array<{ description?: string }>;

export async function runSuite(
  suite: Suite,
  options: {
    trials: number;
    limit?: number;
    cases?: string[];
    concurrency: number;
    cache: boolean;
  },
): Promise<SuiteRecord> {
  const all = testsOf(suite);
  const picked = options.cases
    ? all.filter((t) => options.cases?.includes(t.description ?? ''))
    : all;
  if (options.cases && picked.length === 0) {
    throw new Error(`no case in ${suite.name} matches ${options.cases.join(', ')}`);
  }
  const tests = options.limit ? picked.slice(0, options.limit) : picked;
  const evalRecord = await evaluate(
    { ...suite.config, tests, writeLatestResults: true } as Parameters<typeof evaluate>[0],
    {
      maxConcurrency: options.concurrency,
      repeat: options.trials,
      cache: options.cache,
      showProgressBar: false,
    },
  );
  const rows = (await evalRecord.getResults()) as unknown as RawResult[];
  const cases = toCases(
    rows,
    tests.map((test) => test.description ?? 'unnamed'),
  );
  const metadata = suite.config.metadata as {
    datasetHash: string;
    promptHash: string;
    graderHash: string;
  };
  return {
    suite: suite.name,
    tier: suite.tier,
    datasetHash: metadata.datasetHash,
    promptHash: metadata.promptHash,
    graderHash: metadata.graderHash,
    targetModel: suite.model ?? targetModel,
    judgeModel,
    trialsPerCase: options.trials,
    limited: Boolean(options.limit || options.cases),
    summary: summarize(cases),
    cases,
  };
}
