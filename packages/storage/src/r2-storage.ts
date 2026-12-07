/**
 * R2 storage for files and images. The bucket is private. Uploads go straight from the client with
 * a presigned PUT and every read is a short-lived signed GET. The API never trusts what the client
 * says a file is, and keys are server-chosen UUIDs: user-supplied names never reach a key.
 *
 * Upload. POST /api/files/uploads checks the type allowlist and the 10 MB cap, inserts a `pending`
 * row in app.files and returns a presigned PUT into quarantine/users/{uid}/{uuid} (5 minutes, signs
 * content-type and content-length, so the client must send exactly what it declared; 60 per hour
 * per user). The client PUTs with no auth header. POST /api/files/uploads/:id/complete HEADs the
 * object (the real size must match), reads the first 4100 bytes and sniffs the magic number against
 * the declared type (text types must have none and be valid UTF-8). On success it copies to
 * users/{uid}/{category}/{uuid} with locked headers, deletes the quarantine copy, marks the row
 * `ready` and queues processing. On failure it deletes the object and the pending row. Legacy
 * multipart POST /api/files runs the same checks for old mobile builds; drop it with them.
 *
 * Reads. Rows and chat messages keep the old permanent URL; signFileUrl and signStoredUrl turn it
 * back into a key and sign it for 5 minutes with `Cache-Control: private, no-store` and a pinned
 * content type. Content-Disposition is `inline` only for image, audio and video (never SVG),
 * `attachment` otherwise. URLs that are not ours pass through. GET /api/files/:id/url re-signs an
 * expired one. Every user-facing query filters status = 'ready'.
 *
 * Bucket setup (by hand, touches prod): no public domain or r2.dev; CORS for the app origins,
 * methods PUT and GET, headers Content-Type and Content-Length, no wildcard; lifecycle expiry of
 * quarantine/ after 1 day and rejected/ after 30; an API token scoped to this bucket with Object
 * Read & Write only. Stale pending rows (app_files_pending_createdat_idx) should be deleted after a
 * day. `pnpm --filter @hominem/api backfill:file-security` re-checks old objects, in place.
 *
 * Possession photos use this same pipeline: upload, then POST /api/possessions/:id/images with a
 * ready image file id (attaching twice is a no-op, so a retrying outbox is safe). The link lives in
 * app.possession_images.file_id (cascade delete, partial unique index). Deleting a photo removes
 * the link, not the file. HEIC is not allowed, so clients convert to JPEG or PNG first. MCP has no
 * file or photo tools.
 */
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  buildStoredFileName,
  formatTimestampForFileName,
  getExtensionFromMimeType,
  getFileExtension,
  sanitizeFileName,
} from '@hominem/utils/files';

import { isInlineSafe, SNIFF_BYTES, sniffContent } from './content-sniff';
import { env } from './env';
import { StorageServiceError } from './errors';
import type {
  FileObject,
  FinalizeResult,
  ReverifyResult,
  PreparedUpload,
  StorageOptions,
  StoredFile,
  UploadIntent,
} from './types';
import { isSupportedUploadMimeType } from './upload-policy';

export type StorageCategory = 'csvs' | 'chats' | 'places' | 'images' | 'documents' | 'imports';

const IS_TEST_MODE = process.env.NODE_ENV === 'test';

function resolveFileExtension(filename: string, mimetype: string): string {
  const ext = getFileExtension(filename);
  return ext ? `.${ext}` : getExtensionFromMimeType(mimetype);
}

function getIsLocalStorageEndpoint(endpoint: string): boolean {
  const hostname = new URL(endpoint).hostname;
  return ['localhost', '127.0.0.1', '::1', 'host.docker.internal', 'minio'].includes(hostname);
}

type StorageConnectionConfig = {
  endpoint: string;
  region: string;
  bucketName: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicUrl?: string;
  forcePathStyle: boolean;
};

function getStorageConnectionConfig(): StorageConnectionConfig {
  const isLocalEndpoint = getIsLocalStorageEndpoint(env.R2_ENDPOINT);

  return {
    endpoint: env.R2_ENDPOINT,
    region: isLocalEndpoint ? 'us-east-1' : 'auto',
    bucketName: env.R2_BUCKET_NAME,
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    publicUrl: env.R2_PUBLIC_URL,
    forcePathStyle: isLocalEndpoint,
  };
}

function getBucketAccessError(bucketName: string, error: unknown): StorageServiceError {
  if (!(error instanceof Error)) {
    return new StorageServiceError('storage.bucket.access_unknown', {
      bucketName,
      causeType: typeof error,
    });
  }

  const errorMessage = error.message.toLowerCase();

  if (
    errorMessage.includes('credential access key has length') ||
    errorMessage.includes('signature') ||
    errorMessage.includes('invalidaccesskeyid') ||
    errorMessage.includes('authorizationheadermalformed')
  ) {
    return new StorageServiceError('storage.credentials.invalid', {
      bucketName,
      reason: error.message,
    });
  }

  if (
    errorMessage.includes('access denied') ||
    errorMessage.includes('unauthorized') ||
    errorMessage.includes('forbidden')
  ) {
    return new StorageServiceError('storage.bucket.access_denied', {
      bucketName,
      reason: error.message,
    });
  }

  if (errorMessage.includes('no such bucket') || errorMessage.includes('not found')) {
    return new StorageServiceError('storage.bucket.missing', {
      bucketName,
      reason: error.message,
    });
  }

  if (
    errorMessage.includes('timeout') ||
    errorMessage.includes('econnrefused') ||
    errorMessage.includes('enotfound') ||
    errorMessage.includes('network')
  ) {
    return new StorageServiceError('storage.network.unreachable', {
      bucketName,
      reason: error.message,
    });
  }

  return new StorageServiceError('storage.bucket.access_unknown', {
    bucketName,
    reason: error.message,
    name: error.name,
  });
}

class InMemoryStorageBackend {
  bucketName = 'hominem-test';
  isPublic = false;
  userScoped = true;
  files: Map<string, Buffer> = new Map();
  maxFileSize: number;
  category: StorageCategory;
  pendingUploads: Map<string, { buffer?: Buffer; mimetype: string; size: number }> = new Map();
  preparedUploadKeys: Map<string, { key: string; userId: string }> = new Map();

  constructor(category: StorageCategory, options?: StorageOptions) {
    this.category = category;
    this.maxFileSize = options?.maxFileSize || 50 * 1024 * 1024;
  }

  async storeImmutableObject(userId: string, contentHash: string, buffer: Buffer): Promise<string> {
    const key = `${this.getKey(userId, 'sha256')}/${contentHash}`;
    if (!this.files.has(key)) {
      this.files.set(key, buffer);
    }
    return key;
  }

  markUploadPending(filePath: string, mimetype: string, size: number): void {
    this.pendingUploads.set(filePath, { mimetype, size });
  }

  markPreparedUpload(fileId: string, key: string, userId: string): void {
    this.preparedUploadKeys.set(fileId, { key, userId });
  }

  getPreparedUploadInfo(fileId: string): { key: string; userId: string } | undefined {
    return this.preparedUploadKeys.get(fileId);
  }

  completePendingUpload(filePath: string, buffer: Buffer): void {
    this.files.set(filePath, buffer);
    this.pendingUploads.delete(filePath);
  }

  getKey(userId: string, filename: string): string {
    return `users/${userId}/${this.category}/${filename}`;
  }

  createStoredName(id: string, filename: string, extension: string): string {
    return buildStoredFileName(id, filename, extension);
  }

  isValidFileType(mimetype: string): boolean {
    return isSupportedUploadMimeType(mimetype);
  }

  async ensureBucket(): Promise<void> {
    // No-op for in-memory backend
  }

  quarantineKeyFor(userId: string, id: string): string {
    return `quarantine/users/${userId}/${id}`;
  }

  // Ownership is baked into the key, so a caller can only ever finalize or read their own prefix.
  isOwnedQuarantineKey(userId: string, key: string): boolean {
    return key.startsWith(`quarantine/users/${userId}/`);
  }

  async createUploadIntent(
    input: { mimetype: string; size: number },
    userId: string,
    expiresIn = 300,
  ): Promise<UploadIntent> {
    if (input.size <= 0 || input.size > this.maxFileSize) {
      throw new Error(`File size must be between 1 and ${this.maxFileSize} bytes`);
    }
    if (!this.isValidFileType(input.mimetype)) {
      throw new Error(`Unsupported file type: ${input.mimetype}`);
    }
    const id = crypto.randomUUID();
    const quarantineKey = this.quarantineKeyFor(userId, id);
    return {
      id,
      quarantineKey,
      uploadUrl: `https://storage.test/${quarantineKey}`,
      headers: { 'content-type': input.mimetype },
      expiresAt: new Date(Date.now() + expiresIn * 1000),
    };
  }

  async finalizeUpload(input: {
    id: string;
    userId: string;
    mimetype: string;
    size: number;
    originalName: string;
  }): Promise<FinalizeResult> {
    const quarantineKey = this.quarantineKeyFor(input.userId, input.id);
    const buffer = this.files.get(quarantineKey);
    if (!buffer) return { ok: false, reason: 'missing' };
    if (buffer.byteLength > this.maxFileSize) {
      this.files.delete(quarantineKey);
      return { ok: false, reason: 'too_large' };
    }
    if (buffer.byteLength !== input.size) {
      this.files.delete(quarantineKey);
      return { ok: false, reason: 'size_mismatch' };
    }
    const sniffed = await sniffContent(
      new Uint8Array(buffer.subarray(0, SNIFF_BYTES)),
      input.mimetype,
    );
    if (!sniffed.ok) {
      this.files.delete(quarantineKey);
      return { ok: false, reason: 'content_rejected', detail: sniffed.reason };
    }
    const key = this.getKey(input.userId, input.id);
    this.files.set(key, buffer);
    this.files.delete(quarantineKey);
    return { ok: true, key, size: buffer.byteLength };
  }

  // Backfill: re-check an object stored before direct uploads existed. On success its headers are
  // rewritten in place (same key, so persisted URLs keep working).
  async reverifyObject(
    key: string,
    mimetype: string,
    _options: { dryRun?: boolean } = {},
  ): Promise<ReverifyResult> {
    const buffer = this.files.get(key);
    if (!buffer) return { ok: false, reason: 'missing' };
    if (buffer.byteLength > this.maxFileSize) return { ok: false, reason: 'too_large' };
    const sniffed = await sniffContent(new Uint8Array(buffer.subarray(0, SNIFF_BYTES)), mimetype);
    if (!sniffed.ok) return { ok: false, reason: 'content_rejected', detail: sniffed.reason };
    return { ok: true, size: buffer.byteLength };
  }

  // Parks a failed object under rejected/ instead of deleting it, so nothing is lost for review.
  async moveToRejected(key: string): Promise<void> {
    const buffer = this.files.get(key);
    if (!buffer) return;
    this.files.set(`rejected/${key}`, buffer);
    this.files.delete(key);
  }

  async deleteByKey(key: string): Promise<void> {
    this.files.delete(key);
  }

  async getSignedReadUrl(
    key: string,
    options: { mimetype: string; filename?: string; expiresIn?: number },
  ): Promise<string> {
    return `https://storage.test/${key}?ttl=${options.expiresIn ?? 300}&type=${encodeURIComponent(options.mimetype)}`;
  }

  // Old rows and chat messages persist the permanent public URL. Reads turn that back into a key
  // and sign it, so the stored value never has to change when the bucket goes private.
  keyFromStoredUrl(url: string): string | null {
    const prefix = '/files/';
    if (!url.startsWith(prefix)) return null;
    const key = url.slice(prefix.length);
    return key && !key.includes('..') ? key : null;
  }

  async signStoredUrl(
    url: string,
    options: { mimetype: string; filename?: string; expiresIn?: number },
  ): Promise<string> {
    const key = this.keyFromStoredUrl(url);
    return key ? this.getSignedReadUrl(key, options) : url;
  }

  async createPreparedUpload(
    input: {
      originalName: string;
      mimetype: string;
      size: number;
      filename?: string;
    },
    userId: string,
    expiresIn = 900,
  ): Promise<PreparedUpload> {
    if (input.size > this.maxFileSize) {
      throw new Error(`File size exceeds maximum limit of ${this.maxFileSize} bytes`);
    }

    if (!this.isValidFileType(input.mimetype)) {
      throw new Error(`Unsupported file type: ${input.mimetype}`);
    }

    const id = crypto.randomUUID();
    const originalName = input.originalName || input.filename || 'file';
    const extension = resolveFileExtension(originalName, input.mimetype);
    const storedName = input.filename
      ? this.createStoredName(id, input.filename, extension)
      : `${id}${extension}`;
    const key = this.getKey(userId, storedName);

    this.markPreparedUpload(id, key, userId);

    return {
      id,
      key,
      originalName,
      mimetype: input.mimetype,
      size: input.size,
      uploadUrl: `/api/files/upload-bytes/${id}`,
      headers: {
        'content-type': input.mimetype,
      },
      url: `/files/${id}`,
      uploadedAt: new Date(),
      expiresAt: new Date(Date.now() + expiresIn * 1000),
    };
  }

  async storeFile(
    buffer: Buffer,
    mimetype: string,
    userId: string,
    options?: {
      filename?: string;
      originalName?: string;
    },
  ): Promise<StoredFile> {
    if (buffer.byteLength > this.maxFileSize) {
      throw new Error(`File size exceeds maximum limit of ${this.maxFileSize} bytes`);
    }

    const originalName = options?.originalName || options?.filename || 'file';
    const preparedUpload = await this.createPreparedUpload(
      {
        originalName,
        mimetype,
        size: buffer.byteLength,
        ...(options?.filename ? { filename: options.filename } : {}),
      },
      userId,
      3600,
    );

    this.files.set(preparedUpload.key, buffer);
    this.pendingUploads.delete(preparedUpload.key);

    return {
      id: preparedUpload.id,
      originalName: preparedUpload.originalName,
      filename: preparedUpload.key,
      mimetype,
      size: buffer.byteLength,
      url: preparedUpload.url,
      uploadedAt: preparedUpload.uploadedAt,
    };
  }

  async getFile(fileId: string, userId: string): Promise<ArrayBuffer | null> {
    const files = await this.listUserFiles(userId);
    const file = files.find((f) => f.name.startsWith(fileId));

    if (!file) {
      return null;
    }

    const key = this.getKey(userId, file.name);
    const buffer = this.files.get(key);
    return buffer ? Uint8Array.from(buffer).buffer : null;
  }

  async deleteFile(fileId: string, userId: string): Promise<boolean> {
    const files = await this.listUserFiles(userId);
    const file = files.find((f) => f.name.startsWith(fileId));

    if (!file) {
      return false;
    }

    const key = this.getKey(userId, file.name);
    return this.files.delete(key);
  }

  async getFileUrl(fileId: string, userId: string): Promise<string | null> {
    const files = await this.listUserFiles(userId);
    const file = files.find((f) => f.name.startsWith(fileId));

    if (!file) {
      return null;
    }

    return `/files/${fileId}`;
  }

  async getSignedUrl(filePath: string): Promise<string> {
    return `/files/${filePath}`;
  }

  async fileExists(filePath: string): Promise<boolean> {
    return this.files.has(filePath);
  }

  async getFileByPath(filePath: string): Promise<Buffer | null> {
    return this.files.get(filePath) || null;
  }

  getPublicUrlForPath(filePath: string): string {
    return `/files/${filePath}`;
  }

  getPublicUrl(filePath: string): string {
    return this.getPublicUrlForPath(filePath);
  }

  isOwnedFilePath(userId: string, filePath: string): boolean {
    return filePath.startsWith(`users/${userId}/${this.category}/`);
  }

  async listUserFiles(userId: string): Promise<FileObject[]> {
    const prefix = `users/${userId}/${this.category}/`;
    const userFiles: FileObject[] = [];

    for (const [key, buffer] of this.files.entries()) {
      if (key.startsWith(prefix)) {
        const name = key.replace(prefix, '');
        userFiles.push({ name, size: buffer.byteLength });
      }
    }

    return userFiles;
  }

  async uploadCsvFile(
    fileName: string,
    fileContent: Buffer | string,
    userId: string,
  ): Promise<string> {
    const filename = `${formatTimestampForFileName()}_${sanitizeFileName(fileName)}`;
    const key = this.getKey(userId, filename);

    const buffer = typeof fileContent === 'string' ? Buffer.from(fileContent) : fileContent;
    this.files.set(key, buffer);
    return key;
  }

  async downloadCsvFile(filePath: string): Promise<string> {
    const buffer = this.files.get(filePath);
    if (!buffer) {
      throw new Error('File not found');
    }
    return buffer.toString('utf-8');
  }

  async downloadCsvFileAsBuffer(filePath: string): Promise<Buffer> {
    const buffer = this.files.get(filePath);
    if (!buffer) {
      throw new Error('File not found');
    }
    return buffer;
  }
}

export class R2StorageService {
  private _client?: S3Client;
  private readonly storageConfig: StorageConnectionConfig;
  bucketName!: string;
  category!: StorageCategory;
  maxFileSize!: number;
  isPublic!: boolean;
  userScoped!: boolean;
  preparedUploadKeys: Map<string, { key: string; userId: string }> = new Map();

  constructor(category: StorageCategory, options?: StorageOptions) {
    this.category = category;
    this.maxFileSize = options?.maxFileSize || 50 * 1024 * 1024;
    this.isPublic = options?.isPublic ?? false;
    this.userScoped = category !== 'places';
    this.storageConfig = getStorageConnectionConfig();
    this.bucketName = this.storageConfig.bucketName;
  }

  get client(): S3Client {
    if (!this._client) {
      this._client = new S3Client({
        region: this.storageConfig.region,
        endpoint: this.storageConfig.endpoint,
        credentials: {
          accessKeyId: this.storageConfig.accessKeyId,
          secretAccessKey: this.storageConfig.secretAccessKey,
        },
        forcePathStyle: this.storageConfig.forcePathStyle,
        // Recent SDKs bake a CRC32 into presigned PUTs. It is computed over an empty body at
        // signing time, so R2 rejects the real upload with a 400. Only checksum when required.
        requestChecksumCalculation: 'WHEN_REQUIRED',
        responseChecksumValidation: 'WHEN_REQUIRED',
      });
    }
    return this._client;
  }

  getKey(userId: string, filename: string): string {
    if (this.userScoped) {
      return `users/${userId}/${this.category}/${filename}`;
    }
    return `places/place/${filename}`;
  }

  async ensureBucket(): Promise<void> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucketName }));
    } catch (error) {
      throw getBucketAccessError(this.bucketName, error);
    }
  }

  async uploadCsvFile(
    fileName: string,
    fileContent: Buffer | string,
    userId: string,
  ): Promise<string> {
    await this.ensureBucket();

    const filename = `${formatTimestampForFileName()}_${sanitizeFileName(fileName)}`;
    const key = this.getKey(userId, filename);

    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      Body: fileContent,
      ContentType: 'text/csv',
    });

    await this.client.send(command);
    return key;
  }

  async storeFile(
    buffer: Buffer,
    mimetype: string,
    userId: string,
    options?: {
      filename?: string;
      originalName?: string;
    },
  ): Promise<StoredFile> {
    if (buffer.byteLength > this.maxFileSize) {
      throw new Error(`File size exceeds maximum limit of ${this.maxFileSize} bytes`);
    }

    await this.ensureBucket();

    const originalName = options?.originalName || options?.filename || 'file';
    const preparedUpload = await this.createPreparedUpload(
      {
        originalName,
        mimetype,
        size: buffer.byteLength,
        ...(options?.filename ? { filename: options.filename } : {}),
      },
      userId,
      3600,
    );

    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: preparedUpload.key,
      Body: buffer,
      ContentType: mimetype,
    });

    await this.client.send(command);

    return {
      id: preparedUpload.id,
      originalName: preparedUpload.originalName,
      filename: preparedUpload.key,
      mimetype,
      size: buffer.byteLength,
      url: preparedUpload.url,
      uploadedAt: preparedUpload.uploadedAt,
    };
  }

  async createPreparedUpload(
    input: {
      originalName: string;
      mimetype: string;
      size: number;
      filename?: string;
    },
    userId: string,
    expiresIn = 900,
  ): Promise<PreparedUpload> {
    if (input.size > this.maxFileSize) {
      throw new Error(`File size exceeds maximum limit of ${this.maxFileSize} bytes`);
    }

    if (!this.isValidFileType(input.mimetype)) {
      throw new Error(`Unsupported file type: ${input.mimetype}`);
    }

    await this.ensureBucket();

    const id = crypto.randomUUID();
    const originalName = input.originalName || input.filename || 'file';
    const extension = resolveFileExtension(originalName, input.mimetype);
    const storedName = input.filename
      ? this.createStoredName(id, input.filename, extension)
      : `${id}${extension}`;
    const key = this.getKey(userId, storedName);

    this.markPreparedUpload(id, key, userId);

    const uploadUrl = await getSignedUrl(
      this.client,
      new PutObjectCommand({
        Bucket: this.bucketName,
        Key: key,
        ContentType: input.mimetype,
        ContentLength: input.size,
      }),
      { expiresIn },
    );

    return {
      id,
      key,
      originalName,
      mimetype: input.mimetype,
      size: input.size,
      uploadUrl,
      headers: {
        'content-type': input.mimetype,
      },
      url: this.getPublicUrl(key),
      uploadedAt: new Date(),
      expiresAt: new Date(Date.now() + expiresIn * 1000),
    };
  }

  async downloadCsvFile(filePath: string): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucketName,
      Key: filePath,
    });

    const response = await this.client.send(command);

    if (!response.Body) {
      throw new Error('No file data received');
    }

    return await response.Body.transformToString();
  }

  async downloadCsvFileAsBuffer(filePath: string): Promise<Buffer> {
    const command = new GetObjectCommand({
      Bucket: this.bucketName,
      Key: filePath,
    });

    const response = await this.client.send(command);

    if (!response.Body) {
      throw new Error('No file data received');
    }

    const bytes = await response.Body.transformToByteArray();
    return Buffer.from(bytes);
  }

  async getFile(fileId: string, userId: string): Promise<ArrayBuffer | null> {
    try {
      const files = await this.listUserFiles(userId);
      const file = files.find((f) => f.name.startsWith(fileId));

      if (!file) {
        return null;
      }

      const key = this.getKey(userId, file.name);
      const command = new GetObjectCommand({
        Bucket: this.bucketName,
        Key: key,
      });

      const response = await this.client.send(command);

      if (!response.Body) {
        return null;
      }

      const bytes = await response.Body.transformToByteArray();
      return Uint8Array.from(bytes).buffer;
    } catch {
      return null;
    }
  }

  async deleteFile(fileId: string, userId: string): Promise<boolean> {
    try {
      // Narrowed to the id, because one listing page stops at 1000 keys.
      const files = await this.listUserFiles(userId, fileId);
      const file = files.find((f) => f.name.startsWith(fileId));

      if (!file) {
        return false;
      }

      const key = this.getKey(userId, file.name);
      const command = new DeleteObjectCommand({
        Bucket: this.bucketName,
        Key: key,
      });

      await this.client.send(command);
      return true;
    } catch {
      return false;
    }
  }

  async getFileUrl(fileId: string, userId: string): Promise<string | null> {
    try {
      const files = await this.listUserFiles(userId);
      const file = files.find((f) => f.name.startsWith(fileId));

      if (!file) {
        return null;
      }

      const key = this.getKey(userId, file.name);
      return this.getPublicUrl(key);
    } catch {
      return null;
    }
  }

  async getSignedUrl(filePath: string, expiresIn = 3600): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucketName,
      Key: filePath,
    });

    return getSignedUrl(this.client, command, { expiresIn });
  }

  async fileExists(filePath: string): Promise<boolean> {
    try {
      await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucketName,
          Key: filePath,
        }),
      );

      return true;
    } catch {
      return false;
    }
  }

  async getFileByPath(filePath: string): Promise<Buffer | null> {
    try {
      const response = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucketName,
          Key: filePath,
        }),
      );

      if (!response.Body) {
        return null;
      }

      const bytes = await response.Body.transformToByteArray();
      return Buffer.from(bytes);
    } catch {
      return null;
    }
  }

  getPublicUrlForPath(filePath: string): string {
    return this.getPublicUrl(filePath);
  }

  isOwnedFilePath(userId: string, filePath: string): boolean {
    return filePath.startsWith(`users/${userId}/${this.category}/`);
  }

  async listUserFiles(userId: string, namePrefix = ''): Promise<FileObject[]> {
    const prefix = `users/${userId}/${this.category}/`;
    const client = this.client;

    const command = new ListObjectsV2Command({
      Bucket: this.bucketName,
      Prefix: `${prefix}${namePrefix}`,
    });

    const response = await client.send(command);

    return (response.Contents || []).map((obj): FileObject => {
      const name = obj.Key?.replace(prefix, '') || '';
      const fileObj: FileObject = { name, size: obj.Size ?? 0 };
      if (obj.LastModified) {
        fileObj.lastModified = obj.LastModified;
      }
      return fileObj;
    });
  }

  quarantineKeyFor(userId: string, id: string): string {
    return `quarantine/users/${userId}/${id}`;
  }

  // Ownership is baked into the key, so a caller can only ever finalize or read their own prefix.
  isOwnedQuarantineKey(userId: string, key: string): boolean {
    return key.startsWith(`quarantine/users/${userId}/`);
  }

  // Step 1 of a direct upload: hand the client a short-lived URL that can PUT exactly one object,
  // of exactly this type and size, to a key we picked. No user-supplied name touches the key.
  async createUploadIntent(
    input: { mimetype: string; size: number },
    userId: string,
    expiresIn = 300,
  ): Promise<UploadIntent> {
    if (input.size <= 0 || input.size > this.maxFileSize) {
      throw new Error(`File size must be between 1 and ${this.maxFileSize} bytes`);
    }
    if (!this.isValidFileType(input.mimetype)) {
      throw new Error(`Unsupported file type: ${input.mimetype}`);
    }

    const id = crypto.randomUUID();
    const quarantineKey = this.quarantineKeyFor(userId, id);
    const uploadUrl = await getSignedUrl(
      this.client,
      new PutObjectCommand({
        Bucket: this.bucketName,
        Key: quarantineKey,
        ContentType: input.mimetype,
        ContentLength: input.size,
      }),
      { expiresIn, signableHeaders: new Set(['content-type', 'content-length']) },
    );

    return {
      id,
      quarantineKey,
      uploadUrl,
      headers: { 'content-type': input.mimetype },
      expiresAt: new Date(Date.now() + expiresIn * 1000),
    };
  }

  // Step 2: look at what actually landed. Checks the real size, sniffs the real bytes, and only
  // then copies the object to its servable key with locked-down headers. Bad uploads are deleted.
  async finalizeUpload(input: {
    id: string;
    userId: string;
    mimetype: string;
    size: number;
    originalName: string;
  }): Promise<FinalizeResult> {
    const quarantineKey = this.quarantineKeyFor(input.userId, input.id);

    let head;
    try {
      head = await this.client.send(
        new HeadObjectCommand({ Bucket: this.bucketName, Key: quarantineKey }),
      );
    } catch {
      return { ok: false, reason: 'missing' };
    }

    const actualSize = head.ContentLength ?? 0;
    if (actualSize > this.maxFileSize) {
      await this.deleteByKey(quarantineKey);
      return { ok: false, reason: 'too_large' };
    }
    if (actualSize !== input.size) {
      await this.deleteByKey(quarantineKey);
      return { ok: false, reason: 'size_mismatch' };
    }

    const etag = head.ETag;
    let ranged;
    try {
      ranged = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucketName,
          Key: quarantineKey,
          Range: `bytes=0-${SNIFF_BYTES - 1}`,
          // The presigned PUT stays valid for a few minutes, so the uploader could swap the bytes
          // after the HEAD. Pin every read and the copy to the version we measured.
          ...(etag ? { IfMatch: etag } : {}),
        }),
      );
    } catch (error) {
      if (isPreconditionFailed(error)) {
        await this.deleteByKey(quarantineKey);
        return { ok: false, reason: 'changed' };
      }
      throw error;
    }
    const bytes = ranged.Body ? await ranged.Body.transformToByteArray() : new Uint8Array();
    const sniffed = await sniffContent(bytes, input.mimetype);
    if (!sniffed.ok) {
      await this.deleteByKey(quarantineKey);
      return { ok: false, reason: 'content_rejected', detail: sniffed.reason };
    }

    const key = this.getKey(input.userId, input.id);
    try {
      await this.client.send(
        new CopyObjectCommand({
          Bucket: this.bucketName,
          Key: key,
          CopySource: `${this.bucketName}/${quarantineKey}`,
          ...(etag ? { CopySourceIfMatch: etag } : {}),
          MetadataDirective: 'REPLACE',
          ContentType: input.mimetype,
          ContentDisposition: isInlineSafe(input.mimetype) ? 'inline' : 'attachment',
          CacheControl: 'private, max-age=0, no-store',
        }),
      );
    } catch (error) {
      if (isPreconditionFailed(error)) {
        await this.deleteByKey(quarantineKey);
        return { ok: false, reason: 'changed' };
      }
      throw error;
    }
    await this.deleteByKey(quarantineKey);
    return { ok: true, key, size: actualSize };
  }

  // Backfill: re-check an object stored before direct uploads existed (size, magic bytes). On
  // success its headers are rewritten in place with the locked set, same key, so URLs persisted in
  // rows and chat messages keep resolving.
  async reverifyObject(
    key: string,
    mimetype: string,
    options: { dryRun?: boolean } = {},
  ): Promise<ReverifyResult> {
    let head;
    try {
      head = await this.client.send(new HeadObjectCommand({ Bucket: this.bucketName, Key: key }));
    } catch {
      return { ok: false, reason: 'missing' };
    }
    const size = head.ContentLength ?? 0;
    if (size > this.maxFileSize) return { ok: false, reason: 'too_large' };

    const ranged = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucketName,
        Key: key,
        Range: `bytes=0-${SNIFF_BYTES - 1}`,
      }),
    );
    const bytes = ranged.Body ? await ranged.Body.transformToByteArray() : new Uint8Array();
    const sniffed = await sniffContent(bytes, mimetype);
    if (!sniffed.ok) return { ok: false, reason: 'content_rejected', detail: sniffed.reason };
    if (options.dryRun) return { ok: true, size };

    await this.client.send(
      new CopyObjectCommand({
        Bucket: this.bucketName,
        Key: key,
        CopySource: `${this.bucketName}/${key}`,
        MetadataDirective: 'REPLACE',
        ContentType: mimetype,
        ContentDisposition: isInlineSafe(mimetype) ? 'inline' : 'attachment',
        CacheControl: 'private, max-age=0, no-store',
      }),
    );
    return { ok: true, size };
  }

  // Parks a failed object under rejected/ instead of deleting it, so nothing is lost for review.
  async moveToRejected(key: string): Promise<void> {
    await this.client.send(
      new CopyObjectCommand({
        Bucket: this.bucketName,
        Key: `rejected/${key}`,
        CopySource: `${this.bucketName}/${key}`,
        MetadataDirective: 'REPLACE',
        ContentType: 'application/octet-stream',
        ContentDisposition: 'attachment',
        CacheControl: 'private, max-age=0, no-store',
      }),
    );
    await this.deleteByKey(key);
  }

  async deleteByKey(key: string): Promise<void> {
    try {
      await this.client.send(new DeleteObjectCommand({ Bucket: this.bucketName, Key: key }));
    } catch {
      // Best effort: the bucket lifecycle rule sweeps leftovers in quarantine.
    }
  }

  // The only way a client ever reads an object: a few minutes of access, with the response type
  // and disposition pinned by us rather than trusted from the object.
  async getSignedReadUrl(
    key: string,
    options: { mimetype: string; filename?: string; expiresIn?: number },
  ): Promise<string> {
    const inline = isInlineSafe(options.mimetype);
    const safeName = (options.filename ?? 'file').replace(/[^\w.\- ]+/g, '_').slice(0, 120);
    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.bucketName,
        Key: key,
        ResponseContentType: options.mimetype,
        ResponseContentDisposition: `${inline ? 'inline' : 'attachment'}; filename="${safeName}"`,
        ResponseCacheControl: 'private, no-store',
      }),
      { expiresIn: options.expiresIn ?? 300 },
    );
  }

  // Inverse of getPublicUrl: the object key if this URL points at our bucket, otherwise null
  // (external URLs, e.g. Google photos, are left alone).
  keyFromStoredUrl(url: string): string | null {
    const base = this.getPublicUrl('');
    if (!url.startsWith(base)) return null;
    const rawKey = url.slice(base.length).split(/[?#]/)[0] ?? '';
    let key: string;
    try {
      key = decodeURIComponent(rawKey);
    } catch {
      return null;
    }
    return key && !key.split('/').includes('..') ? key : null;
  }

  async signStoredUrl(
    url: string,
    options: { mimetype: string; filename?: string; expiresIn?: number },
  ): Promise<string> {
    const key = this.keyFromStoredUrl(url);
    return key ? this.getSignedReadUrl(key, options) : url;
  }

  getPublicUrl(key: string): string {
    const endpoint = this.storageConfig.endpoint;
    const bucket = this.storageConfig.bucketName;
    const publicUrl = this.storageConfig.publicUrl;
    if (publicUrl) {
      return `${publicUrl.replace(/\/$/, '')}/${bucket}/${key}`;
    }

    const url = new URL(endpoint);
    if (this.storageConfig.forcePathStyle) {
      return `${url.protocol}//${url.host}/${bucket}/${key}`;
    }
    return `${url.protocol}//${bucket}.${url.host}/${key}`;
  }

  createStoredName(id: string, filename: string, extension: string): string {
    return buildStoredFileName(id, filename, extension);
  }

  isValidFileType(mimetype: string): boolean {
    return isSupportedUploadMimeType(mimetype);
  }

  markPreparedUpload(fileId: string, key: string, userId: string): void {
    this.preparedUploadKeys.set(fileId, { key, userId });
  }

  getPreparedUploadInfo(fileId: string): { key: string; userId: string } | undefined {
    return this.preparedUploadKeys.get(fileId);
  }

  // content-addressed storage for import objects - importing the same bytes twice
  // just returns the existing key instead of writing a duplicate
  async storeImmutableObject(userId: string, contentHash: string, buffer: Buffer): Promise<string> {
    if (!/^[a-f0-9]{64}$/i.test(contentHash)) {
      throw new Error('contentHash must be a SHA-256 hex digest');
    }

    await this.ensureBucket();
    const key = `${this.getKey(userId, 'sha256')}/${contentHash.toLowerCase()}`;
    if (await this.fileExists(key)) {
      return key;
    }

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucketName,
        Key: key,
        Body: buffer,
        ContentType: 'application/octet-stream',
      }),
    );
    return key;
  }
}

type StorageService = R2StorageService | InMemoryStorageBackend;

function createStorageService(category: StorageCategory, options: StorageOptions): StorageService {
  return IS_TEST_MODE
    ? new InMemoryStorageBackend(category, options)
    : new R2StorageService(category, options);
}

export const csvStorageService = createStorageService('csvs', {
  maxFileSize: 50 * 1024 * 1024,
  isPublic: false,
});

export const fileStorageService = createStorageService('chats', {
  maxFileSize: 10 * 1024 * 1024,
  isPublic: true,
});

export const placeImagesStorageService = createStorageService('places', {
  maxFileSize: 10 * 1024 * 1024,
  isPublic: true,
});

export const importStorageService = createStorageService('imports', {
  maxFileSize: 1024 * 1024 * 1024,
  isPublic: false,
});

function isPreconditionFailed(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  if ('name' in error && error.name === 'PreconditionFailed') return true;
  if (!('$metadata' in error) || typeof error.$metadata !== 'object' || !error.$metadata) {
    return false;
  }
  return 'httpStatusCode' in error.$metadata && error.$metadata.httpStatusCode === 412;
}

export const documentStorageService = createStorageService('documents', {
  maxFileSize: 25 * 1024 * 1024,
  isPublic: false,
});

export const imageStorageService = createStorageService('images', {
  maxFileSize: 10 * 1024 * 1024,
  isPublic: true,
});
