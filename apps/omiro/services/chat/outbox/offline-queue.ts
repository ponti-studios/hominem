/** A saved turn older than this asks before it is sent, as the world has moved on. */
const STALE_TURN_MS = 24 * 60 * 60 * 1000;

export function isStale(turn: { createdAt: number }, now = Date.now()): boolean {
  return now - turn.createdAt > STALE_TURN_MS;
}

/** A saved turn that is waiting for service, as the thread shows it. */
export type QueuedTurn = {
  id: string;
  conversationId: string;
  durationMs: number;
  createdAt: number;
  /** Transcription failed: it waits for the person instead of sending itself. */
  held: boolean;
};
