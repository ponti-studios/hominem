import { ArrowUp, Mic, Square, X } from 'lucide-react';
import type { RefObject } from 'react';

import { ChatVoiceOrb, type VoiceOrbState } from './voice-orb';

export function VoiceMicButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label="Start voice input"
      aria-pressed={false}
      title="Voice input may be processed by your browser’s speech provider"
      onClick={onClick}
      className="flex size-10 shrink-0 items-center justify-center rounded-full hover:bg-muted"
    >
      <Mic className="size-5" />
    </button>
  );
}

function formatElapsed(seconds: number) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function VoiceListeningPanel({
  transcript,
  elapsed,
  stopping,
  onCancel,
  onStop,
}: {
  transcript: string;
  elapsed: number;
  stopping: boolean;
  onCancel: () => void;
  onStop: () => void;
}) {
  return (
    <div className="flex w-full min-w-0 flex-1 flex-col gap-1 py-1">
      <div className="flex min-w-0 items-center gap-2">
        <ChatVoiceOrb input="microphone" size={88} state="listening" />
        <div className="flex min-w-0 flex-1 items-center gap-2 text-xs text-muted-foreground">
          <span aria-hidden="true" className="size-2 rounded-full bg-destructive" />
          <span>Listening</span>
          <span aria-live="off" className="tabular-nums">
            {formatElapsed(elapsed)}
          </span>
        </div>
        <button
          type="button"
          aria-label="Cancel recording"
          onClick={onCancel}
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted hover:opacity-80"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
        <button
          type="button"
          aria-label="Stop recording and send"
          disabled={stopping}
          onClick={onStop}
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-foreground text-background transition-opacity hover:opacity-80 disabled:opacity-50"
        >
          <ArrowUp aria-hidden="true" className="size-5" strokeWidth={2.5} />
        </button>
      </div>
      <p
        aria-live="polite"
        className={`line-clamp-2 min-h-5 px-3 text-base leading-5 ${transcript ? '' : 'text-muted-foreground'}`}
      >
        {transcript || 'Start speaking…'}
      </p>
    </div>
  );
}

export function VoiceDock({
  state,
  generationActive,
  onStop,
  audioRef,
}: {
  state: Extract<VoiceOrbState, 'thinking' | 'speaking'>;
  generationActive: boolean;
  onStop: () => void;
  audioRef: RefObject<HTMLAudioElement | null>;
}) {
  const label = state === 'thinking' ? 'Thinking…' : 'Speaking…';
  return (
    <div className="flex w-full min-w-0 flex-1 items-center gap-3 py-1" role="status">
      <ChatVoiceOrb
        state={state}
        size={72}
        input={state === 'speaking' ? 'playback' : 'none'}
        audioRef={audioRef}
      />
      <span className="min-w-0 flex-1 text-sm text-muted-foreground">{label}</span>
      <button
        type="button"
        aria-label={generationActive ? 'Stop' : 'Stop audio'}
        onClick={onStop}
        className="flex size-10 shrink-0 items-center justify-center rounded-full bg-foreground text-background transition-opacity hover:opacity-80"
      >
        <Square aria-hidden="true" className="size-3.5 fill-current" />
      </button>
    </div>
  );
}
