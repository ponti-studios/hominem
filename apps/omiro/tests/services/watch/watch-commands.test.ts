import { describe, expect, it } from 'vitest';

import {
  isBetweenTurns,
  isConversationCommand,
  parseWatchCommand,
} from '~/services/watch/watch-commands';

describe('parseWatchCommand', () => {
  it('parses Watch recording and interrupt commands with optional turn ids', () => {
    expect(parseWatchCommand('interrupt-and-record')).toEqual({ kind: 'recording-started' });
    expect(parseWatchCommand('interrupt-and-record:turn-1')).toEqual({
      kind: 'recording-started',
      turnId: 'turn-1',
    });
    expect(parseWatchCommand('watch-recording-started:t2')).toEqual({
      kind: 'recording-started',
      turnId: 't2',
    });
  });

  it('parses conversation, playback, and interruption commands', () => {
    expect(parseWatchCommand('new-conversation')).toEqual({ kind: 'new-conversation' });
    expect(parseWatchCommand('switch-conversation:chat-9')).toEqual({
      kind: 'switch-conversation',
      id: 'chat-9',
    });
    expect(parseWatchCommand('stop-phone-recording')).toEqual({ kind: 'stop-phone-recording' });
    expect(parseWatchCommand('stop-phone-recording:turn-1')).toEqual({
      kind: 'stop-phone-recording',
    });
    expect(parseWatchCommand('toggle-pause')).toEqual({ kind: 'toggle-pause' });
    expect(parseWatchCommand('watch-recording-failed')).toEqual({ kind: 'recording-failed' });
    expect(parseWatchCommand('watch-recording-cancelled')).toEqual({
      kind: 'recording-cancelled',
    });
  });

  it('parses delivery notes and leaves unknown commands intact', () => {
    expect(parseWatchCommand('recording-submitted:turn-1')).toEqual({
      kind: 'recording-submitted',
      turnId: 'turn-1',
    });
    expect(parseWatchCommand('watch-delivery-queued:t1')).toEqual({
      kind: 'delivery-queued',
      turnId: 't1',
    });
    expect(parseWatchCommand('watch-delivery-transferring:t1')).toEqual({
      kind: 'delivery-transferring',
      turnId: 't1',
    });
    expect(parseWatchCommand('watch-delivery-failed:t1')).toEqual({
      kind: 'delivery-failed',
      turnId: 't1',
    });
    expect(parseWatchCommand('watch-delivery-retry')).toEqual({ kind: 'delivery-retry' });
    expect(parseWatchCommand('watch-delivery-retry:t1')).toEqual({ kind: 'delivery-retry' });
    expect(parseWatchCommand('mystery:payload')).toEqual({
      kind: 'unknown',
      raw: 'mystery:payload',
    });
  });

  it('recognises conversation commands', () => {
    expect(isConversationCommand(parseWatchCommand('new-conversation'))).toBe(true);
    expect(isConversationCommand(parseWatchCommand('switch-conversation:c1'))).toBe(true);
    expect(isConversationCommand(parseWatchCommand('toggle-pause'))).toBe(false);
  });
});

describe('isBetweenTurns', () => {
  it('is true only when nothing is recording, playing, or generating', () => {
    expect(
      isBetweenTurns({
        isPhoneRecording: false,
        playbackActive: false,
        generationStage: null,
      }),
    ).toBe(true);
    expect(
      isBetweenTurns({
        isPhoneRecording: true,
        playbackActive: false,
        generationStage: null,
      }),
    ).toBe(false);
    expect(
      isBetweenTurns({
        isPhoneRecording: false,
        playbackActive: true,
        generationStage: null,
      }),
    ).toBe(false);
    expect(
      isBetweenTurns({
        isPhoneRecording: false,
        playbackActive: false,
        generationStage: 'running',
      }),
    ).toBe(false);
  });
});
