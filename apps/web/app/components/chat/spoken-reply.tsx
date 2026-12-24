import type { GenerationClientInputEvent } from '@hominem/chat/client';
import { useCallback, useEffect, useRef, useState } from 'react';

type Playback = {
  generationId: string;
  chatId?: string;
  queue: string[];
  generated: number;
  heard: number;
  final: boolean;
  seen: Set<number>;
  current: boolean;
  reported: boolean;
};

type StopReason = 'finished' | 'stopped' | 'replaced' | 'failed' | 'cancelled';

export function useSpokenReply(baseUrl: string) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const playback = useRef<Playback | null>(null);
  const stopped = useRef(new Set<string>());
  const spoken = useRef(new Set<string>());
  const [visible, setVisible] = useState(false);
  const [notice, setNotice] = useState('');
  const report = useCallback(
    (state: Playback, reason: StopReason) => {
      if (state.reported || !state.chatId || !state.generated) return;
      state.reported = true;
      void fetch(
        `${baseUrl}/api/chats/${encodeURIComponent(state.chatId)}/generations/${encodeURIComponent(state.generationId)}/speech-heard`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            generatedClips: state.generated,
            heardClips: state.heard,
            heardToEnd: reason === 'finished' && state.final && state.heard === state.generated,
            reason,
          }),
        },
      )
        .then((response) => {
          if (!response.ok && response.status !== 404) {
            throw new Error('Could not save playback progress.');
          }
        })
        .catch(() => setNotice('Could not save spoken playback progress.'));
    },
    [baseUrl],
  );
  const stop = useCallback(
    (reason: StopReason = 'stopped') => {
      const state = playback.current;
      if (state) {
        stopped.current.add(state.generationId);
        report(state, reason);
      }
      playback.current = null;
      audio.current?.pause();
      setVisible(false);
      if (reason !== 'failed') setNotice('');
    },
    [report],
  );
  const advance = useCallback(() => {
    const state = playback.current;
    const player = audio.current;
    if (!state || !player || state.current) return;
    const src = state.queue.shift();
    if (!src) {
      if (!state.final || !state.generated) return;
      state.current = false;
      playback.current = null;
      setVisible(false);
      report(state, 'finished');
      return;
    }
    state.current = true;
    player.src = src;
    setVisible(true);
    void player.play().catch((error: unknown) => {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      if (error instanceof DOMException && error.name === 'NotAllowedError') {
        setNotice('Press play to hear the response.');
        return;
      }
      setNotice('Could not play the spoken response.');
      stop('failed');
    });
  }, [report, stop]);
  useEffect(
    () => () => {
      const state = playback.current;
      if (state) report(state, 'stopped');
      playback.current = null;
      audio.current?.pause();
    },
    [report],
  );
  const onEvent = useCallback(
    (event: GenerationClientInputEvent, chatId?: string) => {
      if ('event' in event) {
        if (playback.current?.generationId === event.generationId) stop('failed');
        return;
      }
      const payload = event.payload;
      if (event.type === 'generation.retry_scheduled') {
        if (playback.current?.generationId === event.generationId) {
          audio.current?.pause();
          playback.current = null;
          spoken.current.delete(event.generationId);
          setVisible(false);
        }
        return;
      }
      if (payload.type === 'generation.committed') {
        if (!spoken.current.has(event.generationId)) {
          setNotice('Spoken response is unavailable.');
        }
        return;
      }
      if (payload.type === 'generation.failed' || payload.type === 'generation.cancelled') {
        if (playback.current?.generationId === event.generationId) {
          stop(payload.type === 'generation.failed' ? 'failed' : 'cancelled');
        }
        return;
      }
      if (payload.type !== 'speech-chunk') return;
      if (stopped.current.has(event.generationId)) return;
      if (payload.final) {
        const current = playback.current;
        if (current?.generationId === event.generationId) {
          current.final = true;
          advance();
        }
        return;
      }
      if (!payload.data) return;
      spoken.current.add(event.generationId);
      if (playback.current?.generationId !== event.generationId) {
        if (playback.current) stop('replaced');
        playback.current = {
          generationId: event.generationId,
          chatId,
          queue: [],
          generated: 0,
          heard: 0,
          final: false,
          seen: new Set(),
          current: false,
          reported: false,
        };
      }
      const state = playback.current;
      state.chatId = chatId ?? state.chatId;
      if (!state.seen.has(payload.index)) {
        state.seen.add(payload.index);
        state.generated++;
        state.queue.push(`data:${payload.mimeType};base64,${payload.data}`);
      }
      advance();
    },
    [advance, stop],
  );
  const cancel = useCallback(() => stop('cancelled'), [stop]);
  const controls = (
    <div className={visible || notice ? 'flex items-center gap-2 pb-2' : 'hidden'}>
      <audio
        ref={audio}
        className={visible ? '' : 'hidden'}
        controls
        aria-label="Spoken response"
        onPlay={() => setNotice('')}
        onEnded={() => {
          const state = playback.current;
          if (!state?.current) return;
          state.heard++;
          state.current = false;
          advance();
        }}
        onError={() => {
          setNotice('Could not play the spoken response.');
          stop('failed');
        }}
      />
      {notice && (
        <span role="status" className="text-sm">
          {notice}
        </span>
      )}
    </div>
  );
  return { onEvent, controls, stop, cancel, active: visible, audioRef: audio };
}
