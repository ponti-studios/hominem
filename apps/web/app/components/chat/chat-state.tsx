import { Button } from '@ponti-studios/ui/primitives';
import { RotateCw } from 'lucide-react';

export function ChatStateArt({
  state,
  compact = false,
}: {
  state: 'loading' | 'error';
  compact?: boolean;
}) {
  return (
    <svg
      aria-hidden="true"
      className={
        compact ? 'size-9 shrink-0 text-muted-foreground' : 'w-56 max-w-full text-muted-foreground'
      }
      fill="none"
      viewBox="0 0 240 152"
    >
      <g className="chat-state-orbit chat-state-orbit-slow">
        <ellipse
          cx="120"
          cy="76"
          rx="92"
          ry="30"
          stroke="currentColor"
          strokeOpacity="0.16"
          strokeWidth="1"
        />
      </g>
      <g className="chat-state-orbit chat-state-orbit-reverse">
        <ellipse
          cx="120"
          cy="76"
          rx="76"
          ry="42"
          stroke="currentColor"
          strokeDasharray="3 9"
          strokeLinecap="round"
          strokeOpacity="0.26"
          strokeWidth="1.2"
        />
        <circle cx="196" cy="76" r="2.5" fill="currentColor" fillOpacity="0.5" />
      </g>
      <g className="chat-state-orbit">
        <ellipse
          cx="120"
          cy="76"
          rx="84"
          ry="38"
          stroke="currentColor"
          strokeOpacity="0.12"
          strokeWidth="1"
        />
        <circle cx="36" cy="76" r="3" fill="currentColor" fillOpacity="0.45" />
      </g>
      <g className="chat-state-float">
        <path
          d="M82 46h76a10 10 0 0 1 10 10v30a10 10 0 0 1-10 10h-32l-13 11v-11H82a10 10 0 0 1-10-10V56a10 10 0 0 1 10-10Z"
          fill="var(--background)"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <circle cx="102" cy="71" r="3" className="chat-state-dot" fill="currentColor" />
        <circle
          cx="120"
          cy="71"
          r="3"
          className="chat-state-dot chat-state-dot-2"
          fill="currentColor"
        />
        <circle
          cx="138"
          cy="71"
          r="3"
          className="chat-state-dot chat-state-dot-3"
          fill="currentColor"
        />
        {state === 'error' ? (
          <g className="text-destructive">
            <circle cx="176" cy="44" r="8" fill="var(--background)" stroke="currentColor" />
            <path
              className="chat-state-ping"
              d="M176 40.5v4.2"
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="1.6"
            />
            <circle className="chat-state-ping" cx="176" cy="48" r="1" fill="currentColor" />
          </g>
        ) : null}
      </g>
    </svg>
  );
}

export function ChatConversationLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="chat-state-enter flex min-h-0 flex-1 flex-col items-center justify-center gap-4 px-6 py-10 text-center"
    >
      <ChatStateArt state="loading" />
      <div className="max-w-sm space-y-1.5">
        <h2 className="text-base font-semibold tracking-tight text-foreground">
          Loading this conversation
        </h2>
        <p className="text-sm text-muted-foreground">Fetching messages and attachments.</p>
      </div>
    </div>
  );
}

export function ChatLoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="chat-state-enter flex min-h-0 flex-1 flex-col items-center justify-center gap-4 px-6 py-10 text-center"
    >
      <ChatStateArt state="error" />
      <div className="max-w-sm space-y-1.5">
        <h2 className="text-base font-semibold tracking-tight text-foreground">
          Couldn’t load this conversation
        </h2>
        <p className="text-sm text-muted-foreground">
          The connection dropped before the messages arrived. Try again — nothing in the thread was
          changed.
        </p>
      </div>
      <Button onClick={onRetry} type="button" variant="secondary">
        <RotateCw aria-hidden="true" className="size-4" />
        Try again
      </Button>
    </div>
  );
}
