import type {
  Attachment,
  AttachmentAdapter,
  CompleteAttachment,
  PendingAttachment,
} from '@assistant-ui/react';
import { createFilesTransport } from '@hominem/rpc/files';
import {
  UPLOAD_ALLOWED_MIME_TYPES,
  UPLOAD_MAX_FILE_COUNT,
  UPLOAD_MAX_FILE_SIZE_BYTES,
} from '@hominem/utils/upload-policy';

const CHAT_IMAGE_MIME_TYPES = UPLOAD_ALLOWED_MIME_TYPES.filter((mimeType) =>
  mimeType.startsWith('image/'),
);

const CHAT_IMAGE_MIME_TYPE_SET = new Set<string>(CHAT_IMAGE_MIME_TYPES);
const MAX_IMAGE_SIZE_MB = Math.round(UPLOAD_MAX_FILE_SIZE_BYTES / (1024 * 1024));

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

export function createChatAttachmentAdapter({
  baseUrl,
  fetchImpl = fetch,
}: {
  baseUrl: string;
  fetchImpl?: FetchImplementation;
}): AttachmentAdapter {
  const files = createFilesTransport({ baseUrl, fetchImpl });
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
        const uploaded = await files.uploadFile({
          file,
          signal: entry.controller.signal,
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
        void files.deleteFile(entry.uploaded.fileId).catch(() => undefined);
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
