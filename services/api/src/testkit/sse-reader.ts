import { parseGenerationWireEvent, type GenerationEvent } from '@hominem/chat';

/** Yield generation events one at a time as they arrive, without waiting for the stream to end. */
export async function* readGenerationEvents(response: Response): AsyncGenerator<GenerationEvent> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Response has no body');
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      buffer += decoder.decode(value, { stream: true });
      let boundary = buffer.indexOf('\n');
      while (boundary !== -1) {
        const line = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 1);
        if (line.startsWith('data: ') && line !== 'data: [DONE]') {
          yield parseGenerationWireEvent(JSON.parse(line.slice('data: '.length)));
        }
        boundary = buffer.indexOf('\n');
      }
    }
  } finally {
    reader.releaseLock();
  }
}
