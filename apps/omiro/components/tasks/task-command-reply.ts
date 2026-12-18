import type { ChangeLine } from '@hominem/rpc/task-change';
import type { TasksCommandOutput, TaskStep } from '@hominem/rpc/types';

export type CommandResult = TasksCommandOutput;

export type CommandReply =
  | { type: 'result'; text: string; result: CommandResult }
  | {
      type: 'receipt';
      message: string;
      lines: ChangeLine[];
      undo: TaskStep[];
      plainTaskId?: string;
    }
  | { type: 'failed'; text: string; message: string };
