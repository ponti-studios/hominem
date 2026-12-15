// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { it, expect, vi } from 'vitest';

import { useLiveTranscript } from '~/components/composer/useLiveTranscript';

let receive: ((event: { text: string }) => void) | undefined;
vi.mock('~/modules/voice-transcriber', () => ({
  default: {
    warmSpeechModel: async () => {},
    startLiveTranscription: async () => {},
    stopLiveTranscription: async () => {},
    addListener: (_event: string, callback: typeof receive) => {
      receive = callback;
      return {
        remove: () => {
          receive = undefined;
        },
      };
    },
  },
}));
it('keeps completed segments across pauses and clears them for a new recording', () => {
  const { result, rerender } = renderHook(
    ({ start, paused }: { start: number | null; paused: boolean }) =>
      useLiveTranscript(start, paused),
    { initialProps: { start: 1, paused: false } },
  );
  const say = (text: string) =>
    act(() => {
      receive?.({ text });
    });
  say('Start');
  say('Start tomorrow');
  rerender({ start: 1, paused: true });
  expect(receive).toBeUndefined();
  say('ignore this');
  rerender({ start: 1, paused: false });
  say('at');
  say('at ten.');
  expect(result.current).toBe('Start tomorrow at ten.');
  rerender({ start: 2, paused: false });
  expect(result.current).toBe('');
  say('New recording');
  expect(result.current).toBe('New recording');
});
