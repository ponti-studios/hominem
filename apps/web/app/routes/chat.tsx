import {
  AuiIf,
  AssistantRuntimeProvider,
  ComposerPrimitive,
  MessagePrimitive,
  ThreadPrimitive,
  useLocalRuntime,
  type ChatModelAdapter,
} from '@assistant-ui/react';

import { PageHeader } from '~/components/design/page-header';

// This temporary spike uses a simulated model; it does not connect to Hominem or persist messages.
const adapter: ChatModelAdapter = {
  async *run({ abortSignal }) {
    const words = 'This is a simulated streaming response from the assistant-ui spike.'.split(' ');
    let text = '';
    for (const word of words) {
      await new Promise((resolve) => setTimeout(resolve, 180));
      if (abortSignal.aborted) return;
      text += `${text ? ' ' : ''}${word}`;
      yield { content: [{ type: 'text', text }] };
    }
  },
};

export default function AssistantUiSpike() {
  const runtime = useLocalRuntime(adapter);
  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <section className="flex min-h-[60svh] w-full flex-col">
        <PageHeader
          title="Assistant UI spike"
          description="Simulated replies · no messages are saved"
        />
        <ThreadPrimitive.Root className="flex min-h-0 flex-1 flex-col">
          <ThreadPrimitive.Viewport className="flex flex-1 flex-col gap-4 overflow-y-auto py-6">
            <AuiIf condition={(state) => state.thread.isEmpty}>
              <p className="text-sm text-muted-foreground">
                Send a message to try the conversation.
              </p>
            </AuiIf>
            <ThreadPrimitive.Messages>
              {({ message }) => (
                <MessagePrimitive.Root
                  className={
                    message.role === 'user'
                      ? 'ml-auto max-w-[85%] rounded-xl bg-muted p-3'
                      : 'mr-auto max-w-[85%] p-3'
                  }
                >
                  <span className="mb-1 block text-xs font-semibold">
                    {message.role === 'user' ? 'You' : 'Assistant'}
                  </span>
                  <MessagePrimitive.Parts />
                </MessagePrimitive.Root>
              )}
            </ThreadPrimitive.Messages>
          </ThreadPrimitive.Viewport>
          <ComposerPrimitive.Root className="flex gap-3 rounded-xl border p-3">
            <ComposerPrimitive.Input
              aria-label="Message"
              placeholder="Write a message"
              className="min-h-12 flex-1 resize-none bg-transparent outline-none"
            />
            <AuiIf condition={(state) => !state.thread.isRunning}>
              <ComposerPrimitive.Send className="self-end rounded-lg bg-foreground px-4 py-2 text-background disabled:opacity-40">
                Send
              </ComposerPrimitive.Send>
            </AuiIf>
            <AuiIf condition={(state) => state.thread.isRunning}>
              <ComposerPrimitive.Cancel className="self-end rounded-lg border px-4 py-2">
                Stop
              </ComposerPrimitive.Cancel>
            </AuiIf>
          </ComposerPrimitive.Root>
        </ThreadPrimitive.Root>
      </section>
    </AssistantRuntimeProvider>
  );
}
