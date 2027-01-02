import type { InferRequestType, InferResponseType } from 'hono/client';

import type { HonoClient } from '../core/api-client';

type _Applications = HonoClient['api']['career']['applications'];

export type CareerApplicationsOutput = InferResponseType<_Applications['$get'], 200>;
export type CareerApplicationDetailOutput = InferResponseType<_Applications[':id']['$get'], 200>;
export type CareerApplicationCreateInput = InferRequestType<
  _Applications['create']['$post']
>['json'];
export type CareerApplicationUpdateInput = InferRequestType<
  _Applications['update']['$post']
>['json'];
export type CareerApplicationUpdateOutput = InferResponseType<
  _Applications['update']['$post'],
  200
>;
export type CareerApplicationNotesOutput = InferResponseType<
  _Applications[':id']['notes']['$get'],
  200
>;
export type CareerApplicationFilesOutput = InferResponseType<
  _Applications[':id']['files']['$get'],
  200
>;
export type CareerDocumentsOutput = InferResponseType<
  HonoClient['api']['career']['documents']['$get'],
  200
>;
