import type { ChatMessageToolCallRecord } from '@hominem/chat';

import { getTaskService } from './task-service-instance';

export function syncAfterChatTasks(toolCalls: ChatMessageToolCallRecord[] | null | undefined) {
  const created = (toolCalls ?? []).some(
    (call) => call.toolName === 'task_create' && call.executionStatus === 'completed',
  );
  if (created) {
    void getTaskService().sync();
  }
}
