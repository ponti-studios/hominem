import { describe, expect, it } from 'vitest';

import { buildWatchStatus, type WatchStatusInput } from '~/services/watch/watch-status';

function input(overrides: Partial<WatchStatusInput> = {}): WatchStatusInput {
  return {
    activeConversation: null,
    recentConversations: [],
    generation: null,
    isPhoneRecording: false,
    playback: { activeMessageId: null, playing: false },
    isOnline: true,
    now: 100,
    ...overrides,
  };
}

describe('buildWatchStatus', () => {
  it('is idle and carries the conversation list, deduped and newest first', () => {
    const status = buildWatchStatus(
      input({
        activeConversation: { id: 'active', title: 'Current' },
        recentConversations: [
          { id: 'old', title: 'Old', updatedAt: 10 },
          { id: 'active', title: 'Stale title', updatedAt: 5 },
          { id: 'new', title: 'New', updatedAt: 50 },
        ],
        now: 123,
      }),
    );

    expect(status).toEqual({
      conversationState: 'IDLE',
      processingPhase: 'idle',
      phoneLinkState: 'CONNECTING',
      deliveryState: 'NONE',
      revision: 123,
      conversation: { id: 'active', title: 'Current' },
      conversations: [
        { id: 'new', title: 'New', updatedAt: 50 },
        { id: 'old', title: 'Old', updatedAt: 10 },
        { id: 'active', title: 'Current', updatedAt: 5 },
      ],
    });
  });

  it('caps the conversation list at eight', () => {
    const recentConversations = Array.from({ length: 12 }, (_, index) => ({
      id: `chat-${index}`,
      title: `Chat ${index}`,
      updatedAt: index,
    }));

    const status = buildWatchStatus(
      input({
        activeConversation: { id: 'active', title: 'Current' },
        recentConversations,
      }),
    );

    expect(status.conversations).toHaveLength(8);
    expect(status.conversations?.[0]?.id).toBe('chat-11');
  });

  it('reports a phone recording as listening', () => {
    const status = buildWatchStatus(input({ isPhoneRecording: true, isOnline: false }));

    expect(status).toMatchObject({
      conversationState: 'LISTENING',
      processingPhase: 'idle',
      offline: true,
    });
  });

  it('reports phone playback, including a paused spoken reply', () => {
    expect(
      buildWatchStatus(
        input({
          playback: { activeMessageId: 'm1', playing: true },
        }),
      ),
    ).toMatchObject({
      conversationState: 'SPEAKING',
      processingPhase: 'playing',
    });

    expect(
      buildWatchStatus(
        input({
          playback: { activeMessageId: 'm1', playing: true, paused: true },
        }),
      ),
    ).toMatchObject({
      conversationState: 'SPEAKING',
      processingPhase: 'playing',
      playbackPaused: true,
    });
  });

  it('reports each generation stage with its matching phase', () => {
    for (const [stage, phase] of [
      ['preparing', 'thinking'],
      ['stopping', 'stopping'],
      ['running', 'responding'],
      ['awaiting_confirmation', 'responding'],
    ] as const) {
      expect(
        buildWatchStatus(
          input({
            generation: { chatId: 'c1', stage },
          }),
        ),
      ).toMatchObject({
        conversationState: 'THINKING',
        processingPhase: phase,
      });
    }
  });

  it('returns to idle after a committed or cancelled generation', () => {
    for (const stage of ['committed', 'cancelled'] as const) {
      expect(buildWatchStatus(input({ generation: { chatId: 'c1', stage } }))).toMatchObject({
        conversationState: 'IDLE',
        processingPhase: 'idle',
      });
    }
  });

  it('surfaces generation and processing failures as processing errors', () => {
    expect(
      buildWatchStatus(
        input({
          generation: { chatId: 'c1', stage: 'failed', error: 'nope' },
        }),
      ),
    ).toMatchObject({
      conversationState: 'ERROR',
      errorKind: 'PROCESSING',
      errorMessage: 'nope',
    });

    expect(buildWatchStatus(input({ processingError: 'transcription failed' }))).toMatchObject({
      conversationState: 'ERROR',
      errorKind: 'PROCESSING',
      errorMessage: 'transcription failed',
    });
  });

  it('lets an active generation supersede a stale transcription failure', () => {
    const status = buildWatchStatus(
      input({
        processingError: 'no words',
        generation: { chatId: 'c1', stage: 'running' },
      }),
    );
    expect(status).toMatchObject({
      conversationState: 'THINKING',
      processingPhase: 'responding',
    });
  });

  it('reports a Watch clip being transcribed or queued as thinking', () => {
    expect(buildWatchStatus(input({ watchPhase: 'transcribing' }))).toMatchObject({
      conversationState: 'THINKING',
      processingPhase: 'transcribing',
    });
    expect(buildWatchStatus(input({ watchPhase: 'thinking' }))).toMatchObject({
      conversationState: 'THINKING',
      processingPhase: 'thinking',
    });
  });

  it('prefers active playback and recording over a delayed Watch phase', () => {
    expect(
      buildWatchStatus(
        input({
          playback: { activeMessageId: 'm1', playing: true },
          watchPhase: 'thinking',
        }),
      ).conversationState,
    ).toBe('SPEAKING');
    expect(
      buildWatchStatus(input({ isPhoneRecording: true, watchPhase: 'transcribing' }))
        .conversationState,
    ).toBe('LISTENING');
  });
});
