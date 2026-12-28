import { afterEach, describe, expect, it, vi } from 'vitest';

import { createCareerTransport } from './career';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  onmessage: ((event: MessageEvent<string>) => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;

  constructor(readonly url: string) {
    FakeEventSource.instances.push(this);
  }

  emit(data: string) {
    this.onmessage?.(new MessageEvent('message', { data }));
  }

  close() {
    this.closed = true;
  }
}

describe('createCareerTransport', () => {
  afterEach(() => {
    FakeEventSource.instances = [];
  });

  it('sends resume convert, analyze, customize, and slug requests to the API', async () => {
    const calls: Array<{ url: string; method: string; init?: RequestInit }> = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, method: init?.method ?? 'GET', ...(init ? { init } : {}) });
      if (url.endsWith('/api/career/resume/convert')) {
        return jsonResponse({ message: 'Resume uploaded and processed successfully' });
      }
      if (url.endsWith('/api/career/resume/analyze')) {
        return jsonResponse({ jobId: 'job-1', fileUrl: 'https://files.test/resume.pdf' });
      }
      if (url.endsWith('/api/career/resume/customize')) {
        return jsonResponse({
          customizedResume: 'Tailored resume',
          jobAnalysis: null,
          metadata: {
            format: 'professional',
            targetLength: 'standard',
            focusAreas: [],
            generatedAt: '2026-12-28T00:00:00.000Z',
            portfolio_id: 'user-1',
            job_posting_word_count: 2,
          },
        });
      }
      return jsonResponse({ slug: 'jane-doe', isAvailable: true });
    });

    const transport = createCareerTransport({
      baseUrl: 'https://api.test',
      fetchImpl,
    });
    const file = new File(['resume'], 'resume.pdf', { type: 'application/pdf' });

    const converted = await transport.convertResume({ file, replaceExisting: true });
    expect(converted.ok).toBe(true);

    const analyzed = await transport.analyzeResume({ fileId: 'file-1' });
    expect(analyzed.result).toEqual({ jobId: 'job-1', fileUrl: 'https://files.test/resume.pdf' });

    const customized = await transport.customizeResume({
      request: { job_posting: 'Senior engineer', resumeFormat: 'professional' },
    });
    expect(customized.result.customizedResume).toBe('Tailored resume');

    const slug = await transport.checkSlugAvailability({
      slug: 'jane-doe',
      currentProfileId: 'profile-1',
    });
    expect(slug.result.isAvailable).toBe(true);

    expect(calls.map((call) => call.url)).toEqual([
      'https://api.test/api/career/resume/convert',
      'https://api.test/api/career/resume/analyze',
      'https://api.test/api/career/resume/customize',
      'https://api.test/api/career/profile/slug-available?slug=jane-doe&currentProfileId=profile-1',
    ]);
    expect(calls[0]?.method).toBe('POST');
    const convertForm = calls[0]?.init?.body;
    expect(convertForm).toBeInstanceOf(FormData);
    if (!(convertForm instanceof FormData)) throw new Error('expected multipart form');
    expect(convertForm.get('replaceExisting')).toBe('true');
    const pdf = convertForm.get('pdf');
    expect(pdf).toBeInstanceOf(File);
    if (!(pdf instanceof File)) throw new Error('expected the PDF file');
    expect(pdf.name).toBe('resume.pdf');

    const analyzeForm = calls[1]?.init?.body;
    if (!(analyzeForm instanceof FormData)) throw new Error('expected multipart form');
    expect(analyzeForm.get('fileId')).toBe('file-1');
    expect(JSON.parse(String(calls[2]?.init?.body))).toEqual({
      job_posting: 'Senior engineer',
      resumeFormat: 'professional',
    });
  });

  it('uploads profile images and documents as multipart form data', async () => {
    const calls: Array<{ url: string; body: unknown }> = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, body: init?.body });
      if (url.endsWith('/image')) return jsonResponse({ imageUrl: '/profile.png' });
      return jsonResponse({
        document: {
          id: 'doc-1',
          url: 'https://files.test/resume.pdf',
          name: 'resume.pdf',
          size: 6,
          displayName: 'resume.pdf',
        },
      });
    });

    const transport = createCareerTransport({ baseUrl: 'https://api.test', fetchImpl });
    const image = new File(['image'], 'avatar.png', { type: 'image/png' });
    expect(await transport.uploadProfileImage(image)).toMatchObject({
      ok: true,
      result: { imageUrl: '/profile.png' },
    });

    const document = new File(['resume'], 'resume.pdf', { type: 'application/pdf' });
    expect(await transport.uploadDocument(document)).toMatchObject({
      ok: true,
      result: { document: { id: 'doc-1' } },
    });
    expect(calls.map((call) => call.url)).toEqual([
      'https://api.test/api/career/profile/image',
      'https://api.test/api/career/documents',
    ]);
    expect(calls.every((call) => call.body instanceof FormData)).toBe(true);
  });

  it('opens the resume analysis SSE stream and parses events', () => {
    vi.stubGlobal('EventSource', FakeEventSource);
    try {
      const transport = createCareerTransport({ baseUrl: 'https://api.test' });
      const events: unknown[] = [];
      const close = transport.subscribeResumeAnalysis({
        jobId: 'job-1',
        onEvent: (event) => events.push(event),
      });

      const source = FakeEventSource.instances[0];
      if (!source) throw new Error('expected an EventSource');
      expect(source.url).toBe('https://api.test/api/career/resume/jobs/job-1/stream');
      source.emit(
        JSON.stringify({
          jobId: 'job-1',
          stage: 'done',
          label: 'Ready to review',
          percent: 100,
        }),
      );
      expect(events).toHaveLength(1);
      close();
      expect(source.closed).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
