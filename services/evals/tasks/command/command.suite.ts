import { z } from 'zod';

import {
  buildTaskCommandMessages,
  TASK_COMMAND_MAX_TOKENS,
  TaskCommandOutputSchema,
  type CommandTask,
} from '../../../api/src/application/task-command.prompt';
import { loadJson, timeBlockModel, type Golden } from '../../lib/golden';
import { defineTextSuite, fileAssertion } from '../../lib/suite';

// The prompt, context and schema come straight from the API, so this measures what ships.
const promptUrl = new URL('../../../api/src/application/task-command.prompt.ts', import.meta.url);
const casesUrl = new URL('./cases.json', import.meta.url);
const tasksUrl = new URL('./tasks.json', import.meta.url);
const assertionUrl = new URL('../../assertions/task-command.ts', import.meta.url);
const tasks = await loadJson<CommandTask[]>(tasksUrl);

// promptfoo's validator rejects the draft marker zod adds.
const { $schema: _draft, ...jsonSchema } = z.toJSONSchema(TaskCommandOutputSchema);

const suite = await defineTextSuite({
  model: timeBlockModel,
  name: 'task-command',
  description: 'One sentence becomes the right task creates, finds, updates and deletes',
  tier: 'regression',
  cases: await loadJson<Golden[]>(casesUrl),
  datasetFiles: [casesUrl, tasksUrl],
  promptFiles: [promptUrl, assertionUrl],
  messages: (golden) => {
    const metadata = golden.additionalMetadata ?? {};
    const extra = metadata.extraTask as CommandTask | undefined;
    return buildTaskCommandMessages({
      text: golden.input,
      // A Sunday morning.
      referenceDate: '2026-12-06T18:00:00.000Z',
      timezone: 'America/Los_Angeles',
      tasks: extra ? [...tasks, extra] : tasks,
      currentRef: metadata.currentRef as string | undefined,
      chosenRef: metadata.chosenRef as string | undefined,
    });
  },
  schema: jsonSchema,
  assertions: [fileAssertion('task-command.ts', undefined, 'fields')],
});

// Match production's call: this model requires some reasoning, and the answer cap is
// the same, so a long reply isn't cut off at promptfoo's default.
for (const provider of suite.config.providers as { config: Record<string, unknown> }[]) {
  provider.config.reasoning = { effort: 'low' };
  provider.config.max_tokens = TASK_COMMAND_MAX_TOKENS;
}

export default suite;
