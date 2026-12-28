import { createTransportClient, transportUrl, type TransportOptions } from './core/transport';
import type {
  CareerSlugAvailabilityResult,
  CustomizeResumeApiRequest,
  CustomizeResumeApiResponse,
  ResumeAnalysisResult,
  SseResumeEvent,
  UploadResumeApiResponse,
} from './types/career.types';

export type {
  CareerSlugAvailabilityResult,
  CustomizeResumeApiRequest,
  CustomizeResumeApiResponse,
  JobAnalysis,
  ResumeAnalysisResult,
  ResumeAnalysisStage,
  ResumeConvertStage,
  ResumeImportDiff,
  ResumeListItemChange,
  ResumeScalarFieldChange,
  SseResumeEvent,
  UploadResumeApiResponse,
} from './types/career.types';

export interface CareerTransport {
  convertResume: (input: {
    file: File;
    replaceExisting?: boolean | undefined;
    signal?: AbortSignal | undefined;
  }) => Promise<{ ok: boolean; status: number; result: UploadResumeApiResponse }>;
  analyzeResume: (input: {
    file?: File | undefined;
    fileId?: string | undefined;
    signal?: AbortSignal | undefined;
  }) => Promise<{ ok: boolean; status: number; result: ResumeAnalysisResult }>;
  customizeResume: (input: {
    request: CustomizeResumeApiRequest;
    signal?: AbortSignal | undefined;
  }) => Promise<{ ok: boolean; status: number; result: CustomizeResumeApiResponse }>;
  checkSlugAvailability: (input: {
    slug: string;
    currentProfileId?: string | undefined;
    signal?: AbortSignal | undefined;
  }) => Promise<{ ok: boolean; status: number; result: CareerSlugAvailabilityResult }>;
  subscribeResumeAnalysis: (input: {
    jobId: string;
    onEvent: (event: SseResumeEvent) => void;
    onError?: (() => void) | undefined;
  }) => () => void;
  uploadProfileImage: (
    image: File,
  ) => Promise<{ ok: boolean; status: number; result: { imageUrl: string } }>;
  uploadDocument: (file: File) => Promise<{
    ok: boolean;
    status: number;
    result: {
      document: { id: string; url: string; name: string; size: number; displayName: string };
    };
  }>;
}

export function createCareerTransport(options: TransportOptions): CareerTransport {
  const client = createTransportClient(options);

  return {
    async convertResume({ file, replaceExisting, signal }) {
      const form = new FormData();
      form.set('pdf', file);
      if (replaceExisting) form.set('replaceExisting', 'true');

      const response = await client.api.career.resume.convert.$post(undefined, {
        init: { body: form, ...(signal ? { signal } : {}) },
      });
      let result: UploadResumeApiResponse;
      try {
        result = await response.json();
      } catch {
        result = {
          error: response.ok
            ? 'Upload succeeded but the response was unreadable. Refresh your profile page to check your profile.'
            : 'Server returned an unreadable error response. Try again.',
          stage: 'request',
          retryable: true,
        };
      }
      return { ok: response.ok, status: response.status, result };
    },

    async analyzeResume({ file, fileId, signal }) {
      const form = new FormData();
      if (file) form.set('pdf', file);
      if (fileId) form.set('fileId', fileId);

      const response = await client.api.career.resume.analyze.$post(undefined, {
        init: { body: form, ...(signal ? { signal } : {}) },
      });
      const result: ResumeAnalysisResult = await response.json();
      return { ok: response.ok, status: response.status, result };
    },

    async customizeResume({ request, signal }) {
      const response = await client.api.career.resume.customize.$post(undefined, {
        init: {
          body: JSON.stringify(request),
          headers: { 'Content-Type': 'application/json' },
          ...(signal ? { signal } : {}),
        },
      });
      const result: CustomizeResumeApiResponse = await response.json();
      return { ok: response.ok, status: response.status, result };
    },

    async checkSlugAvailability({ slug, currentProfileId, signal }) {
      const response = await client.api.career.profile['slug-available'].$get(
        {
          query: {
            slug,
            ...(currentProfileId ? { currentProfileId } : {}),
          },
        },
        { init: signal ? { signal } : {} },
      );
      let result: CareerSlugAvailabilityResult;
      try {
        result = await response.json();
      } catch {
        result = {};
      }
      return { ok: response.ok, status: response.status, result };
    },

    subscribeResumeAnalysis({ jobId, onEvent, onError }) {
      const source = new EventSource(
        transportUrl(
          options.baseUrl,
          `/api/career/resume/jobs/${encodeURIComponent(jobId)}/stream`,
        ),
        { withCredentials: true },
      );
      source.onmessage = (event) => {
        const parsed: SseResumeEvent = JSON.parse(event.data);
        onEvent(parsed);
      };
      source.onerror = () => {
        onError?.();
      };
      return () => source.close();
    },

    async uploadProfileImage(image) {
      const form = new FormData();
      form.set('image', image);
      const response = await client.api.career.profile.image.$post(undefined, {
        init: { body: form },
      });
      const result: { imageUrl: string } = await response.json();
      return { ok: response.ok, status: response.status, result };
    },

    async uploadDocument(file) {
      const form = new FormData();
      form.set('file', file);
      const response = await client.api.career.documents.$post(undefined, {
        init: { body: form },
      });
      const result: {
        document: { id: string; url: string; name: string; size: number; displayName: string };
      } = await response.json();
      return { ok: response.ok, status: response.status, result };
    },
  };
}
