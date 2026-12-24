import type { InferRequestType, InferResponseType } from 'hono/client';

import type { HonoClient } from '../core/api-client';

type _BrainDumpExtractEndpoint = HonoClient['api']['capture']['extract']['$post'];
export type BrainDumpExtractInput = InferRequestType<_BrainDumpExtractEndpoint>['json'];
export type BrainDumpExtractOutput = InferResponseType<_BrainDumpExtractEndpoint, 200>;
export type BrainDumpProposal = BrainDumpExtractOutput['proposal'];
export type BrainDumpTaskDraft = BrainDumpProposal['tasks'][number];
export type BrainDumpNoteDraft = BrainDumpProposal['notes'][number];

type _BrainDumpCommitEndpoint = HonoClient['api']['capture']['commit']['$post'];
export type BrainDumpCommitInput = InferRequestType<_BrainDumpCommitEndpoint>['json'];
export type BrainDumpCommitOutput = InferResponseType<_BrainDumpCommitEndpoint, 201>;

type _BrainDumpStateEndpoint = HonoClient['api']['capture'][':captureId']['$get'];
export type BrainDumpCaptureState = InferResponseType<_BrainDumpStateEndpoint, 200>;
