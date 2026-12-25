import { LOCATION_TOOL_NAME } from '@hominem/chat';
import { useEffect, useEffectEvent, useRef } from 'react';

/** Answers each location request once, as soon as the chat shows it. */
export function useAnswerLocationRequest(
  pending: { toolCallId: string; toolName: string } | undefined,
  answer: () => Promise<void>,
) {
  const answered = useRef<string>(null);
  const onRequest = useEffectEvent(() => {
    void answer().catch(() => undefined);
  });
  const toolCallId = pending?.toolName === LOCATION_TOOL_NAME ? pending.toolCallId : undefined;

  useEffect(() => {
    if (!toolCallId || answered.current === toolCallId) {
      return;
    }
    answered.current = toolCallId;
    onRequest();
  }, [toolCallId]);
}
