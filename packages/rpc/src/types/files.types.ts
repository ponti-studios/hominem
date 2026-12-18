import type { InferRequestType, InferResponseType } from 'hono/client';

import type { HonoClient } from '../core/api-client';

type UploadRoute = HonoClient['api']['files']['$post'];

export type UploadResponse = InferResponseType<UploadRoute, 200>;
export type UploadedFileDto = UploadResponse['file'];

type _FilesListEndpoint = HonoClient['api']['files']['$get'];

export type ListFilesInput = InferRequestType<_FilesListEndpoint>['query'];
export type ListFilesOutput = InferResponseType<_FilesListEndpoint, 200>;
export type FileListItemDto = ListFilesOutput['files'][number];

export interface ProcessedFile {
  id: string;
  originalName: string;
  type: 'image' | 'document' | 'audio' | 'video' | 'unknown';
  mimetype: string;
  size: number;
  content?: string;
  textContent?: string;
  metadata?: Record<string, unknown>;
  thumbnail?: string;
  duration?: number;
  transcription?: string;
}

export interface UploadedFile extends ProcessedFile {
  url: string;
  uploadedAt: Date;
  vectorIds?: string[];
}
