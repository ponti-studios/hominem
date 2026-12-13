import { ChatGenerationStore } from '../chat/chat-generation-store';

// The production server starts this listener at boot (index.ts). Every durable event reaches an SSE
// subscriber through Postgres NOTIFY, so a stream that has to hear about something another request
// did (a cancel, a replay following a live run) only works with it on. It is shared by every test
// app in a file and stopped when the last one closes.
let holders = 0;

export async function acquireGenerationEventListener(): Promise<void> {
  holders += 1;
  if (holders > 1) return;
  ChatGenerationStore.start();
  // LISTEN is issued asynchronously and has no ready signal; give the connection a moment.
  await new Promise((resolve) => setTimeout(resolve, 300));
}

export async function releaseGenerationEventListener(): Promise<void> {
  holders -= 1;
  if (holders === 0) await ChatGenerationStore.stop();
}
