import type {
  Attachment,
  AttachmentAdapter,
  CompleteAttachment,
  PendingAttachment,
} from '@assistant-ui/react';
import {
  UPLOAD_ALLOWED_MIME_TYPES,
  UPLOAD_MAX_FILE_COUNT,
  UPLOAD_MAX_FILE_SIZE_BYTES,
} from '@hominem/storage/constants';
import { z } from 'zod';

export const CHAT_IMAGE_MIME_TYPES = UPLOAD_ALLOWED_MIME_TYPES.filter((mimeType) =>
  mimeType.startsWith('image/'),
);

const CHAT_IMAGE_MIME_TYPE_SET = new Set<string>(CHAT_IMAGE_MIME_TYPES);
const MAX_IMAGE_SIZE_MB = Math.round(UPLOAD_MAX_FILE_SIZE_BYTES / (1024 * 1024));

const uploadIntentSchema = z.object({
  id: z.uuid(),
  method: z.literal('PUT').optional(),
  uploadUrl: z.string().min(1),
  headers: z.record(z.string(), z.string()),
});

const completedUploadSchema = z.object({
  success: z.literal(true),
  file: z.object({
    id: z.uuid(),
    url: z.string().min(1),
  }),
});

type UploadedImage = {
  fileId: string;
  url: string;
};

type UploadEntry = {
  cancelled: boolean;
  controller: AbortController;
  uploaded?: UploadedImage;
};

type FetchImplementation = typeof fetch;

function generateId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
}

function imageValidationError(file: File): string | undefined {
  if (!CHAT_IMAGE_MIME_TYPE_SET.has(file.type)) {
    return 'Unsupported image type. Use JPEG, PNG, GIF or WebP.';
  }
  if (file.size === 0) return 'Image is empty.';
  if (file.size > UPLOAD_MAX_FILE_SIZE_BYTES) {
    return `Image must be ${MAX_IMAGE_SIZE_MB} MB or smaller.`;
  }
  return undefined;
}

async function responseErrorMessage(response: Response, fallback: string): Promise<string> {
  const body: unknown = await response.json().catch(() => null);
  if (body && typeof body === 'object' && 'message' in body) {
    const message = body.message;
    if (typeof message === 'string' && message.trim()) return message;
  }
  return `${fallback} (${response.status})`;
}

export type UploadChatImageOptions = {
  baseUrl: string;
  file: File;
  signal?: AbortSignal;
  fetchImpl?: FetchImplementation;
};

export async function uploadChatImage({
  baseUrl,
  file,
  signal,
  fetchImpl = fetch,
}: UploadChatImageOptions): Promise<UploadedImage> {
  const intentResponse = await fetchImpl(`${baseUrl}/api/files/uploads`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ originalName: file.name, mimetype: file.type, size: file.size }),
    signal,
  });
  if (!intentResponse.ok) {
    throw new Error(await responseErrorMessage(intentResponse, 'Upload failed'));
  }
  const intent = uploadIntentSchema.parse(await intentResponse.json());

  const uploadResponse = await fetchImpl(intent.uploadUrl, {
    method: intent.method ?? 'PUT',
    headers: intent.headers,
    body: file,
    signal,
  });
  if (!uploadResponse.ok) throw new Error(`Upload failed (${uploadResponse.status})`);

  const completeResponse = await fetchImpl(
    `${baseUrl}/api/files/uploads/${encodeURIComponent(intent.id)}/complete`,
    {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal,
    },
  );
  if (!completeResponse.ok) {
    throw new Error(await responseErrorMessage(completeResponse, 'Upload failed'));
  }
  const completed = completedUploadSchema.parse(await completeResponse.json());
  return { fileId: completed.file.id, url: completed.file.url };
}

export function createChatAttachmentAdapter({
  baseUrl,
  fetchImpl = fetch,
}: {
  baseUrl: string;
  fetchImpl?: FetchImplementation;
}): AttachmentAdapter {
  const uploads = new Map<string, UploadEntry>();

  return {
    accept: CHAT_IMAGE_MIME_TYPES.join(','),

    async *add({ file }): AsyncGenerator<PendingAttachment, void> {
      const id = generateId();
      const base: PendingAttachment = {
        id,
        type: 'image',
        name: file.name,
        contentType: file.type,
        file,
        status: { type: 'requires-action', reason: 'composer-send' },
      };

      const problem =
        imageValidationError(file) ??
        (uploads.size >= UPLOAD_MAX_FILE_COUNT
          ? `You can attach up to ${UPLOAD_MAX_FILE_COUNT} images at a time.`
          : undefined);
      if (problem) {
        uploads.set(id, { cancelled: false, controller: new AbortController() });
        yield {
          ...base,
          status: { type: 'incomplete', reason: 'error', message: problem },
        };
        return;
      }

      const entry: UploadEntry = { cancelled: false, controller: new AbortController() };
      uploads.set(id, entry);
      let attachment: PendingAttachment = {
        ...base,
        contentType: file.type,
        status: { type: 'running', reason: 'uploading', progress: 0 },
      };
      yield attachment;

      try {
        const uploaded = await uploadChatImage({
          baseUrl,
          file,
          signal: entry.controller.signal,
          fetchImpl,
        });
        if (entry.cancelled) return;

        entry.uploaded = uploaded;
        attachment = {
          ...attachment,
          content: [
            {
              type: 'file',
              data: uploaded.url,
              filename: file.name,
              mimeType: file.type,
              sourceType: 'url',
              providerMetadata: { hominem: { fileId: uploaded.fileId } },
            },
          ],
          status: { type: 'requires-action', reason: 'composer-send' },
        };
        yield attachment;
      } catch (error) {
        if (entry.cancelled) return;
        attachment = {
          ...attachment,
          status: {
            type: 'incomplete',
            reason: 'error',
            message: error instanceof Error && error.message ? error.message : 'Upload failed.',
          },
        };
        yield attachment;
      }
    },

    async remove(attachment: Attachment): Promise<void> {
      const entry = uploads.get(attachment.id);
      if (!entry) return;
      entry.cancelled = true;
      entry.controller.abort();
      uploads.delete(attachment.id);
      if (entry.uploaded) {
        void fetchImpl(`${baseUrl}/api/files/${encodeURIComponent(entry.uploaded.fileId)}`, {
          method: 'DELETE',
          credentials: 'include',
        }).catch(() => undefined);
      }
    },

    async send(attachment: PendingAttachment): Promise<CompleteAttachment> {
      const entry = uploads.get(attachment.id);
      if (!entry?.uploaded || !attachment.content) {
        const message =
          attachment.status.type === 'incomplete' && attachment.status.message
            ? attachment.status.message
            : 'Image upload failed. Remove it and try again.';
        throw new Error(message);
      }
      uploads.delete(attachment.id);
      return {
        ...attachment,
        status: { type: 'complete' },
        content: attachment.content,
      };
    },
  };
}
