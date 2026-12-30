export const VOICE_ERROR_CODES = [
  'INVALID_FORMAT',
  'TOO_LARGE',
  'AUTH',
  'QUOTA',
  'TRANSCRIBE_FAILED',
] as const;

export type VoiceErrorCode = (typeof VOICE_ERROR_CODES)[number];

export function isVoiceErrorCode(code: string | undefined): code is VoiceErrorCode {
  return typeof code === 'string' && VOICE_ERROR_CODES.some((known) => known === code);
}

export const VOICE_TRANSPORTS = ['hono-rpc'] as const;

export type VoiceTransport = (typeof VOICE_TRANSPORTS)[number];

export const VOICE_EVENTS = [
  'voice_record_started',
  'voice_record_stopped',
  'voice_record_discarded',
  'voice_transcribe_requested',
  'voice_transcribe_succeeded',
  'voice_transcribe_failed',
] as const;

export type VoiceEventName = (typeof VOICE_EVENTS)[number];

export const VOICE_DISCARD_REASONS = [
  'user-cancelled',
  'unmounted',
  'navigated-away',
  'backgrounded',
] as const;

export type VoiceDiscardReason = (typeof VOICE_DISCARD_REASONS)[number];

export interface VoiceEventPayload {
  platform: 'web' | 'mobile-ios';
  mimeType?: string;
  sizeBytes?: number;
  durationMs?: number;
  errorCode?: VoiceErrorCode;
  provider?: string;
  model?: string;
  transport?: VoiceTransport;
  streamMode?: 'stream' | 'request-response';
  stage?: 'request_prepare' | 'transport_send' | 'first_token' | 'complete';
  reason?: VoiceDiscardReason;
}

export function emitVoiceEvent(event: VoiceEventName, payload: VoiceEventPayload) {
  const eventData = { event, ...payload };
  console.info('[voice-event]', JSON.stringify(eventData));
}
