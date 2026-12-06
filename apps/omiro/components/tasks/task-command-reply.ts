import type { ChangeLine } from '@hominem/rpc/task-change';
import type { TasksCommandOutput, TaskStep } from '@hominem/rpc/types';

export type CommandResult = TasksCommandOutput;

/** What the card above the box is showing. */
export type CommandReply =
  | { type: 'result'; text: string; result: CommandResult }
  // `plainTaskId` marks a task saved on the device, which Undo removes there too.
  | {
      type: 'receipt';
      message: string;
      lines: ChangeLine[];
      undo: TaskStep[];
      plainTaskId?: string;
    }
  | { type: 'failed'; text: string; message: string };
