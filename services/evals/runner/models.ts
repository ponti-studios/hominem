import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';

import { getModelCapabilityProfile } from '../../../packages/ai/src/model-capabilities';
import { REPLY_MODELS, replyModelName } from '../../../packages/chat/src/reply-models';
import {
  DEFAULT_REPLY_LENGTH,
  DEFAULT_REPLY_STYLE,
  getMaxOutputTokens,
  withLengthReminder,
} from '../../../packages/chat/src/reply-profile';
import { buildChatSystemPrompt } from '../../api/src/chat/chat-prompts';
import { judgeModel, type CriteriaGolden } from '../lib/golden';
import type { ModelResult, Question, Score } from '../lib/models';
import type { Suite } from '../lib/suite';
import { discoverSuites } from './discover';
import { buildModelsReport } from './models-report';
import { runSuite } from './run-suite';
import type { SuiteRecord } from './types';

const root = new URL('../../../', import.meta.url).pathname;
const run = promisify(execFile);

type BenchRow = {
  arm: string;
  runs: number;
  passRate: number;
  actionP50Ms?: number | null;
  usdPer1kTurns: number;
};
type Bench = { summary: BenchRow[]; errors: unknown[] };

/** The same model, reasoning effort and output cap the app sends for a reply. */
export function asTheAppSends(suite: Suite, model: string): Suite {
  const [provider] = suite.config.providers as Array<{ config: Record<string, unknown> }>;
  const { temperature: _temperature, ...config } = provider?.config ?? {};
  const reasoning = getModelCapabilityProfile(model).reasoning;
  return {
    ...suite,
    model,
    config: {
      ...suite.config,
      providers: [
        {
          id: `openrouter:${model}`,
          config: {
            ...config,
            max_tokens: getMaxOutputTokens(model),
            ...(reasoning ? { passthrough: { reasoning } } : {}),
          },
        },
      ],
    },
  };
}

/** Swaps a suite's saved copy of the chat prompt for the app's own. */
export function withAppPrompt(suite: Suite): Suite {
  type Test = { vars: { golden: CriteriaGolden } };
  const tests = (suite.config.tests as Test[]).map((test) => ({
    ...test,
    vars: {
      ...test.vars,
      messages: withLengthReminder(
        [
          {
            role: 'system',
            content: buildChatSystemPrompt(DEFAULT_REPLY_LENGTH, undefined, DEFAULT_REPLY_STYLE),
          },
          { role: 'user', content: test.vars.golden.input },
        ],
        DEFAULT_REPLY_LENGTH,
      ),
    },
  }));
  return { ...suite, config: { ...suite.config, tests } };
}

/** Runs one of the API's chat benchmarks and reads what it measured. */
async function bench(script: string, model: string, trials: number, out: string, extra: string[]) {
  const args = ['--filter', '@hominem/api', 'exec', 'tsx', '--tsconfig', 'tsconfig.dev.json'];
  // The script exits 1 when any call failed, after writing what did run.
  await run(
    'pnpm',
    [
      ...args,
      `scripts/${script}`,
      '--model',
      model,
      '--trials',
      `${trials}`,
      '--out',
      out,
      ...extra,
    ],
    { cwd: root, maxBuffer: 64 * 1024 * 1024 },
  ).catch(() => undefined);
  return JSON.parse(await readFile(out, 'utf8')) as Bench;
}

export function score(rows: readonly BenchRow[]): Score {
  const total = rows.reduce((sum, row) => sum + row.runs, 0);
  const passed = rows.reduce((sum, row) => sum + Math.round(row.passRate * row.runs), 0);
  return { passed, total };
}

const suiteScore = (record: SuiteRecord): Score => {
  const graded = record.cases.flatMap((entry) => entry.trials).filter((trial) => !trial.error);
  return { passed: graded.filter((trial) => trial.pass).length, total: graded.length };
};

async function compareOne(model: string, suites: Suite[], trials: number, dir: string) {
  const file = model.replace('/', '_');
  const turn = await bench('bench-chat-turn.ts', model, trials, `${dir}/turn-${file}.json`, [
    '--arms',
    'routed',
  ]);
  const followUp = await bench(
    'bench-chat-followup.ts',
    model,
    trials,
    `${dir}/follow-${file}.json`,
    [],
  );
  const records: SuiteRecord[] = [];
  for (const suite of suites) {
    const prompted = suite.name === 'chat-assistant' ? withAppPrompt(suite) : suite;
    records.push(
      await runSuite(asTheAppSends(prompted, model), { trials, concurrency: 4, cache: false }),
    );
  }
  const [replies, actions] = records as [SuiteRecord, SuiteRecord];
  const toolRows = turn.summary;
  const result: ModelResult = {
    id: model,
    name: replyModelName(model),
    reply: suiteScore(replies),
    tools: score(toolRows),
    followUps: score(followUp.summary.filter((row) => row.arm === 'results')),
    actions: suiteScore(actions),
    toolP50Ms: toolRows[0]?.actionP50Ms ?? null,
    usdPer1kToolTurns: toolRows[0]?.usdPer1kTurns ?? 0,
    errors:
      turn.errors.length + followUp.errors.length + replies.summary.errors + actions.summary.errors,
  };
  return { result, replies };
}

function questions(
  suite: Suite,
  answered: Array<{ id: string; replies: SuiteRecord }>,
): Question[] {
  const tests = suite.config.tests as Array<{
    description: string;
    vars: { golden: CriteriaGolden };
  }>;
  return tests.map(({ description, vars }) => ({
    name: description,
    input: vars.golden.input,
    criteria: [...vars.golden.criteria],
    answers: answered.map(({ id, replies }) => {
      const trial = replies.cases.find((entry) => entry.id === description)?.trials[0];
      return {
        model: id,
        text: trial?.output ?? trial?.error ?? '',
        pass: trial?.pass ?? false,
        reason: trial?.reason ?? '',
      };
    }),
  }));
}

export async function compareModels(options: { models?: string[]; trials: number }) {
  if (!process.env.OPENROUTER_API_KEY) throw new Error('OPENROUTER_API_KEY is required');
  const all = await discoverSuites();
  const suites = ['chat-assistant', 'chat-actions'].map((name) => {
    const suite = all.find((entry) => entry.name === name);
    if (!suite) throw new Error(`Missing suite ${name}`);
    return suite;
  });
  const dir = `${root}services/evals/runs/models-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  await mkdir(dir, { recursive: true });
  const models = options.models ?? REPLY_MODELS.map((model) => model.id);
  const results: ModelResult[] = [];
  const answered: Array<{ id: string; replies: SuiteRecord }> = [];
  // One model at a time, so their timings do not compete.
  for (const id of models) {
    console.log(`> ${id}`);
    const { result, replies } = await compareOne(id, suites, options.trials, dir);
    if (result.tools.total + result.reply.total === 0) {
      throw new Error(`No call to ${id} succeeded. Check OPENROUTER_API_KEY. Logs are in ${dir}`);
    }
    results.push(result);
    answered.push({ id, replies });
  }
  const data = {
    judgeModel,
    trials: options.trials,
    results,
    questions: questions(suites[0]!, answered),
  };
  await writeFile(`${dir}/results.json`, `${JSON.stringify(data, null, 2)}\n`);
  const report = await buildModelsReport(data, dir);
  console.log(`report: ${report}`);
}
