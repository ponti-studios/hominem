import {
  createTransportClient,
  responseErrorMessage,
  type TransportOptions,
} from './core/transport';

export interface UploadFileInput {
  file: File;
  signal?: AbortSignal | undefined;
}

export interface UploadedFileReference {
  fileId: string;
  url: string;
}

export interface FilesTransport {
  uploadFile: (input: UploadFileInput) => Promise<UploadedFileReference>;
  deleteFile: (fileId: string) => Promise<boolean>;
}

export function createFilesTransport(options: TransportOptions): FilesTransport {
  const client = createTransportClient(options);

  return {
    async uploadFile({ file, signal }) {
      const intentResponse = await client.api.files.uploads.$post(undefined, {
        init: {
          body: JSON.stringify({
            originalName: file.name,
            mimetype: file.type,
            size: file.size,
          }),
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          ...(signal ? { signal } : {}),
        },
      });
      if (!intentResponse.ok) {
        throw new Error(await responseErrorMessage(intentResponse, 'Upload failed'));
      }
      const intent = await intentResponse.json();
      const fetchImpl = options.fetchImpl ?? fetch;
      const uploadResponse = await fetchImpl(intent.uploadUrl, {
        method: intent.method ?? 'PUT',
        headers: intent.headers,
        body: file,
        ...(signal ? { signal } : {}),
      });
      if (!uploadResponse.ok) throw new Error(`Upload failed (${uploadResponse.status})`);

      const completeResponse = await client.api.files.uploads[':fileId'].complete.$post(
        { param: { fileId: intent.id } },
        {
          init: {
            headers: { Accept: 'application/json' },
            ...(signal ? { signal } : {}),
          },
        },
      );
      if (!completeResponse.ok) {
        throw new Error(await responseErrorMessage(completeResponse, 'Upload failed'));
      }
      const completed = await completeResponse.json();
      return { fileId: completed.file.id, url: completed.file.url };
    },

    async deleteFile(fileId) {
      const response = await client.api.files[':fileId'].$delete({ param: { fileId } });
      return response.ok;
    },
  };
}
