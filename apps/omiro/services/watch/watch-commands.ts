export type WatchCommand =
  | { kind: 'recording-started'; turnId?: string }
  | { kind: 'recording-submitted'; turnId?: string }
  | { kind: 'delivery-queued'; turnId?: string }
  | { kind: 'delivery-transferring'; turnId?: string }
  | { kind: 'delivery-failed'; turnId?: string }
  | { kind: 'delivery-retry' }
  | { kind: 'new-conversation' }
  | { kind: 'switch-conversation'; id?: string }
  | { kind: 'stop-phone-recording' }
  | { kind: 'recording-failed' }
  | { kind: 'recording-cancelled' }
  | { kind: 'toggle-pause' }
  | { kind: 'tap' }
  | { kind: 'unknown'; raw: string };

export function parseWatchCommand(raw: string): WatchCommand {
  const separator = raw.indexOf(':');
  const name = separator === -1 ? raw : raw.slice(0, separator);
  const id = separator === -1 ? undefined : raw.slice(separator + 1) || undefined;

  switch (name) {
    case 'watch-recording-started':
    case 'interrupt-and-record':
      return { kind: 'recording-started', ...(id ? { turnId: id } : {}) };
    case 'recording-submitted':
      return { kind: 'recording-submitted', ...(id ? { turnId: id } : {}) };
    case 'watch-delivery-queued':
      return { kind: 'delivery-queued', ...(id ? { turnId: id } : {}) };
    case 'watch-delivery-transferring':
      return { kind: 'delivery-transferring', ...(id ? { turnId: id } : {}) };
    case 'watch-delivery-failed':
      return { kind: 'delivery-failed', ...(id ? { turnId: id } : {}) };
    case 'watch-delivery-retry':
      return { kind: 'delivery-retry' };
    case 'new-conversation':
      return { kind: 'new-conversation' };
    case 'switch-conversation':
      return { kind: 'switch-conversation', ...(id ? { id } : {}) };
    case 'stop-phone-recording':
      return { kind: 'stop-phone-recording' };
    case 'watch-recording-failed':
      return { kind: 'recording-failed' };
    case 'watch-recording-cancelled':
      return { kind: 'recording-cancelled' };
    case 'toggle-pause':
      return { kind: 'toggle-pause' };
    case 'tap':
      return { kind: 'tap' };
    default:
      return { kind: 'unknown', raw };
  }
}

export function isConversationCommand(command: WatchCommand): boolean {
  return command.kind === 'new-conversation' || command.kind === 'switch-conversation';
}

export function isBetweenTurns(input: {
  isPhoneRecording: boolean;
  playbackActive: boolean;
  generationStage?: string | null;
}): boolean {
  return !input.isPhoneRecording && !input.playbackActive && !input.generationStage;
}
