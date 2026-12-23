import type { InferRequestType, InferResponseType } from 'hono/client';

import type { HonoClient } from '../core/api-client';

type VoiceCleanupRoute = HonoClient['api']['voice']['cleanup']['$post'];
type VoiceTranscribeRoute = HonoClient['api']['voice']['transcribe']['$post'];

export type VoiceCleanupInput = InferRequestType<VoiceCleanupRoute>['json'];
export type VoiceCleanupOutput = InferResponseType<VoiceCleanupRoute, 200>;
export type VoiceTranscribeInput = InferRequestType<VoiceTranscribeRoute>['json'];
export type VoiceTranscribeOutput = InferResponseType<VoiceTranscribeRoute, 200>;
