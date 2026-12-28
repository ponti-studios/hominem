import { describe, expect, it } from 'vitest';

import {
  isAllowedFileType,
  isSupportedUploadMimeType,
  normalizeMissingUploadMimeType,
  resolveUploadMimeType,
  UPLOAD_ALLOWED_MIME_TYPES,
  UPLOAD_MAX_FILE_SIZE_BYTES,
  validateFile,
} from './upload-policy';

describe('upload policy', () => {
  it('recognises the supported upload mime types', () => {
    expect(isSupportedUploadMimeType('image/jpeg')).toBe(true);
    expect(isSupportedUploadMimeType('application/pdf')).toBe(true);
    expect(isSupportedUploadMimeType('application/zip')).toBe(false);
  });

  it('falls back to PDF for missing or generic mime types on PDF file names', () => {
    expect(normalizeMissingUploadMimeType(undefined, 'resume.PDF')).toBe('application/pdf');
    expect(normalizeMissingUploadMimeType('application/octet-stream', 'resume.pdf')).toBe(
      'application/pdf',
    );
    expect(normalizeMissingUploadMimeType('application/octet-stream', 'photo.png')).toBe('');
    expect(resolveUploadMimeType({ name: 'resume.pdf', size: 10, type: 'application/pdf' })).toBe(
      'application/pdf',
    );
  });

  it('validates file size and allowed types', () => {
    const options = {
      maxSizeBytes: UPLOAD_MAX_FILE_SIZE_BYTES,
      allowedTypes: UPLOAD_ALLOWED_MIME_TYPES,
    };

    expect(validateFile({ name: 'photo.jpg', size: 1024, type: 'image/jpeg' }, options)).toEqual({
      valid: true,
    });
    expect(
      validateFile(
        { name: 'photo.jpg', size: UPLOAD_MAX_FILE_SIZE_BYTES + 1, type: 'image/jpeg' },
        options,
      ),
    ).toEqual({ valid: false, error: 'File size must be less than 10MB' });
    expect(
      validateFile(
        { name: 'archive.zip', size: 1024, type: 'application/zip' },
        { maxSizeBytes: 1024, allowedTypes: ['application/pdf'] },
      ),
    ).toEqual({
      valid: false,
      error: 'File type not allowed. Allowed types: application/pdf',
    });
    expect(isAllowedFileType({ name: 'resume.pdf', size: 10 }, ['application/pdf'])).toBe(true);
  });
});
