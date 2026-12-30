import groceries from '@hominem/chat/fixtures/blocks/groceries.json';
import spendingChart from '@hominem/chat/fixtures/blocks/spending-chart.json';
import { HonoProvider } from '@hominem/rpc/react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { ChatShellProvider } from '~/components/chat/chat-shell-context';
import { CodeHeader } from '~/components/chat/code-header';

import ChatSpike from './chat';

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
vi.stubGlobal(
  'IntersectionObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
vi.stubGlobal(
  'Path2D',
  class {
    moveTo() {}
    arc() {}
  },
);

vi.mock('react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router')>()),
  useRouteLoaderData: () => ({ apiBaseUrl: 'https://api.test' }),
}));

const requests: { path: string; message: string; fileIds?: string[] }[] = [];
const server = setupServer(
  http.get('https://api.test/api/chats', () => HttpResponse.json({ items: [], nextCursor: null })),
  http.get('https://api.test/api/inbox/sidebar', () =>
    HttpResponse.json({ pinned: [], chats: [], notes: [] }),
  ),
  http.get('https://api.test/api/chats/:chatId/messages', () => HttpResponse.json([])),
  http.get('https://api.test/api/chats/:chatId/usage', ({ params }) =>
    HttpResponse.json({
      chatId: String(params.chatId),
      requestCount: 0,
      succeededCount: 0,
      failedCount: 0,
      usageAvailableCount: 0,
      promptTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      totalCostUsd: 0,
      lastUsedAt: null,
      byModel: [],
    }),
  ),
  http.post('https://api.test/api/chats/start-stream', async ({ request }) => {
    const body = z
      .object({
        generationId: z.string(),
        message: z.string(),
        fileIds: z.array(z.string()).optional(),
      })
      .parse(await request.json());
    requests.push({
      path: 'start',
      message: body.message,
      ...(body.fileIds ? { fileIds: body.fileIds } : {}),
    });
    return stream(body.generationId, true);
  }),
  http.post('https://api.test/api/chats/chat-1/stream', async ({ request }) => {
    const body = z
      .object({
        generationId: z.string(),
        message: z.string(),
        fileIds: z.array(z.string()).optional(),
      })
      .parse(await request.json());
    requests.push({
      path: 'follow-up',
      message: body.message,
      ...(body.fileIds ? { fileIds: body.fileIds } : {}),
    });
    return stream(body.generationId, false);
  }),
);

function stream(generationId: string, first: boolean) {
  const events = [
    ...(first
      ? [
          {
            version: 1,
            generationId,
            sequence: 1,
            type: 'generation.accepted',
            payload: { type: 'generation.accepted', chatId: 'chat-1' },
          },
        ]
      : []),
    {
      version: 1,
      generationId,
      sequence: 2,
      type: 'text-delta',
      payload: { type: 'text-delta', text: first ? 'First answer' : 'Second answer' },
    },
    {
      version: 1,
      generationId,
      sequence: 3,
      type: 'generation.committed',
      payload: {
        type: 'generation.committed',
        message: { content: first ? 'First answer' : 'Second answer', reasoning: null },
      },
    },
  ];
  return new HttpResponse(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''), {
    headers: { 'content-type': 'text/event-stream' },
  });
}

function installRecognition({
  failStart,
  failConstruct,
}: { failStart?: boolean; failConstruct?: boolean } = {}) {
  class FakeRecognition {
    static instances: FakeRecognition[] = [];
    continuous = false;
    interimResults = false;
    onresult:
      | ((event: { results: { 0?: { transcript: string }; isFinal: boolean }[] }) => void)
      | null = null;
    onerror: ((event: { error: string }) => void) | null = null;
    onend: (() => void) | null = null;
    constructor() {
      if (failConstruct) throw new Error('No recognizer');
      FakeRecognition.instances.push(this);
    }
    start() {
      if (failStart) throw new Error('Could not start');
    }
    stop() {
      this.onend?.();
    }
    abort() {
      this.onerror?.({ error: 'aborted' });
    }
  }
  vi.stubGlobal('SpeechRecognition', FakeRecognition);
  vi.stubGlobal('webkitSpeechRecognition', undefined);
  return FakeRecognition;
}

function encodeEvents(
  generationId: string,
  events: { sequence: number | null; [k: string]: unknown }[],
) {
  return new HttpResponse(
    events
      .map((event) => `data: ${JSON.stringify({ version: 1, generationId, ...event })}\n\n`)
      .join(''),
    { headers: { 'content-type': 'text/event-stream' } },
  );
}

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
  requests.length = 0;
  vi.stubGlobal('SpeechRecognition', undefined);
  vi.stubGlobal('webkitSpeechRecognition', undefined);
});
afterAll(() => server.close());

const TEST_IMAGE_ID = '11111111-1111-4111-8111-111111111111';

function imageFile(name = 'photo.png', type = 'image/png', bytes = [137, 80, 78, 71]) {
  return new File([new Uint8Array(bytes)], name, { type });
}

function chooseImage(file: File) {
  fireEvent.click(screen.getByRole('button', { name: 'Add images' }));
  const input = document.querySelector('input[type="file"]');
  if (!(input instanceof HTMLInputElement)) throw new Error('File picker input was not created');
  expect(input.accept).toBe('image/jpeg,image/png,image/gif,image/webp');
  Object.defineProperty(input, 'files', { configurable: true, value: [file] });
  fireEvent.change(input);
}

function mockImageUpload(file: File, fileId = TEST_IMAGE_ID) {
  const calls = { intents: 0, puts: 0, completes: 0 };
  server.use(
    http.post('https://api.test/api/files/uploads', async ({ request }) => {
      calls.intents += 1;
      const body = z
        .object({
          originalName: z.string(),
          mimetype: z.string(),
          size: z.number(),
        })
        .parse(await request.json());
      expect(body).toEqual({ originalName: file.name, mimetype: file.type, size: file.size });
      return HttpResponse.json({
        id: fileId,
        method: 'PUT',
        uploadUrl: `https://storage.test/upload/${fileId}`,
        headers: { 'content-type': file.type },
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
      });
    }),
    http.put('https://storage.test/upload/:fileId', async ({ request, params }) => {
      calls.puts += 1;
      expect(params.fileId).toBe(fileId);
      expect(request.headers.get('content-type')).toBe(file.type);
      expect((await request.arrayBuffer()).byteLength).toBe(file.size);
      return new HttpResponse(null, { status: 200 });
    }),
    http.post('https://api.test/api/files/uploads/:fileId/complete', ({ params }) => {
      calls.completes += 1;
      expect(params.fileId).toBe(fileId);
      return HttpResponse.json({
        success: true,
        file: {
          id: fileId,
          originalName: file.name,
          type: 'image',
          mimetype: file.type,
          size: file.size,
          url: 'https://files.test/photo.png',
          uploadedAt: new Date().toISOString(),
          vectorIds: [],
        },
      });
    }),
  );
  return calls;
}

function sendButton() {
  const button = screen.getByRole('button', { name: 'Send' });
  if (!(button instanceof HTMLButtonElement)) throw new Error('Send button not found');
  return button;
}

function renderChat() {
  return render(
    <HonoProvider config={{ baseUrl: 'https://api.test' }}>
      <ChatShellProvider>
        <ChatSpike />
      </ChatShellProvider>
    </HonoProvider>,
  );
}

function openConversations() {
  fireEvent.click(screen.getByRole('button', { name: 'Show conversations' }));
}

describe('chat spike', () => {
  it('removes the Chat page heading and keeps conversations collapsed by default', () => {
    renderChat();
    expect(screen.queryByRole('heading', { name: 'Chat' })).toBeNull();
    expect(screen.queryByRole('complementary', { name: 'Conversations' })).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Show conversations' }).getAttribute('aria-expanded'),
    ).toBe('false');
    openConversations();
    expect(screen.getByRole('complementary', { name: 'Conversations' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Hide conversations' })).toBeDefined();
  });

  it('shows the conversation actions menu on a new chat with actions disabled', async () => {
    const user = userEvent.setup();
    renderChat();
    await user.click(screen.getByRole('button', { name: 'Conversation actions' }));
    expect(
      (await screen.findByRole('menuitem', { name: 'Cost' })).getAttribute('aria-disabled'),
    ).toBe('true');
    expect(screen.getByRole('menuitem', { name: 'Delete' }).getAttribute('aria-disabled')).toBe(
      'true',
    );
  });

  it('opens the brain dump capture from the composer', () => {
    renderChat();
    fireEvent.click(screen.getByTitle('Brain dump'));
    expect(screen.getByRole('dialog', { name: 'Brain dump' })).toBeDefined();
    expect(screen.getByLabelText("What's on your mind?")).toBeDefined();
  });

  it('shows voice in the send slot until typing swaps it for send', async () => {
    renderChat();
    const input = screen.getByLabelText('Message');
    const voice = screen.getByRole('button', { name: 'Start voice input' });
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
    expect(input.compareDocumentPosition(voice) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.change(input, { target: { value: 'Hello' } });
    expect(await screen.findByRole('button', { name: 'Send' })).toBeDefined();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Start voice input' })).toBeNull(),
    );

    fireEvent.change(input, { target: { value: '' } });
    expect(await screen.findByRole('button', { name: 'Start voice input' })).toBeDefined();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Send' })).toBeNull());
  });

  it('shows an error when speech recognition is unavailable', () => {
    vi.stubGlobal('SpeechRecognition', undefined);
    vi.stubGlobal('webkitSpeechRecognition', undefined);
    renderChat();
    fireEvent.click(screen.getByRole('button', { name: 'Start voice input' }));
    expect(screen.getByRole('alert').textContent).toContain('Voice input is unavailable');
    expect(requests).toEqual([]);
  });

  it('transcribes a voice turn and plays and reports the spoken reply', async () => {
    class FakeRecognition {
      static instances: FakeRecognition[] = [];
      continuous = false;
      interimResults = false;
      onresult:
        | ((event: { results: { 0: { transcript: string }; isFinal: boolean }[] }) => void)
        | null = null;
      onerror = null;
      onend: (() => void) | null = null;
      constructor() {
        FakeRecognition.instances.push(this);
      }
      start() {}
      stop() {
        this.onend?.();
      }
      abort() {}
    }
    vi.stubGlobal('SpeechRecognition', FakeRecognition);
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    const reports: unknown[] = [];
    server.use(
      http.post('https://api.test/api/chats/start-stream', async ({ request }) => {
        const body = z
          .object({ generationId: z.string(), message: z.string(), responseModality: z.string() })
          .parse(await request.json());
        expect(body.message).toBe('Hello by voice');
        expect(body.responseModality).toBe('audio');
        const events = [
          {
            version: 1,
            generationId: body.generationId,
            sequence: 1,
            type: 'generation.accepted',
            payload: { type: 'generation.accepted', chatId: 'chat-1' },
          },
          {
            version: 1,
            generationId: body.generationId,
            sequence: null,
            type: 'speech-chunk',
            payload: {
              type: 'speech-chunk',
              index: 0,
              mimeType: 'audio/mpeg',
              data: 'AA==',
              final: false,
            },
          },
          {
            version: 1,
            generationId: body.generationId,
            sequence: null,
            type: 'speech-chunk',
            payload: { type: 'speech-chunk', index: 1, mimeType: '', data: '', final: true },
          },
          {
            version: 1,
            generationId: body.generationId,
            sequence: 2,
            type: 'generation.committed',
            payload: {
              type: 'generation.committed',
              message: { content: 'Spoken answer', reasoning: null },
            },
          },
        ];
        return new HttpResponse(
          events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''),
          { headers: { 'content-type': 'text/event-stream' } },
        );
      }),
      http.post(
        'https://api.test/api/chats/chat-1/generations/:id/speech-heard',
        async ({ request }) => {
          reports.push(await request.json());
          return HttpResponse.json({});
        },
      ),
    );
    try {
      renderChat();
      fireEvent.click(screen.getByRole('button', { name: 'Start voice input' }));
      expect(screen.getByRole('button', { name: 'Stop recording and send' })).toBeDefined();
      FakeRecognition.instances
        .at(-1)
        ?.onresult?.({ results: [{ 0: { transcript: 'Hello by voice' }, isFinal: true }] });
      fireEvent.click(screen.getByRole('button', { name: 'Stop recording and send' }));
      await screen.findByText('Spoken answer');
      const audio = screen.getByLabelText('Spoken response');
      expect(audio.getAttribute('src')).toBe('data:audio/mpeg;base64,AA==');
      expect(play).toHaveBeenCalled();
      fireEvent.ended(audio);
      await waitFor(() =>
        expect(reports).toEqual([
          { generatedClips: 1, heardClips: 1, heardToEnd: true, reason: 'finished' },
        ]),
      );
    } finally {
      vi.stubGlobal('SpeechRecognition', undefined);
      play.mockRestore();
      pause.mockRestore();
    }
  });

  it('shows listening state, live transcript, and orb; cancel discards the recording', async () => {
    const Recognition = installRecognition();
    renderChat();
    fireEvent.click(screen.getByRole('button', { name: 'Start voice input' }));
    expect(screen.getByLabelText('Voice orb: listening')).toBeDefined();
    expect(screen.getByText('Listening')).toBeDefined();
    expect(screen.getByText('0:00')).toBeDefined();
    Recognition.instances.at(-1)?.onresult?.({
      results: [{ 0: { transcript: 'half a sentence' }, isFinal: false }],
    });
    expect(await screen.findByText('half a sentence')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel recording' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Start voice input' })).toBeDefined(),
    );
    expect(screen.queryByText('half a sentence')).toBeNull();
    expect(requests).toEqual([]);
  });

  it('shows thinking then speaking orb states and stops spoken playback', async () => {
    const Recognition = installRecognition();
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    const reports: unknown[] = [];
    let sendSpeech = () => {};
    server.use(
      http.post('https://api.test/api/chats/start-stream', async ({ request }) => {
        const { generationId } = z.object({ generationId: z.string() }).parse(await request.json());
        const encode = (sequence: number | null, payload: object) =>
          new TextEncoder().encode(
            `data: ${JSON.stringify({ version: 1, generationId, sequence, ...payload })}\n\n`,
          );
        return new HttpResponse(
          new ReadableStream({
            start(controller) {
              controller.enqueue(
                encode(1, {
                  type: 'generation.accepted',
                  payload: { type: 'generation.accepted', chatId: 'chat-1' },
                }),
              );
              sendSpeech = () => {
                controller.enqueue(
                  encode(null, {
                    type: 'speech-chunk',
                    payload: {
                      type: 'speech-chunk',
                      index: 0,
                      mimeType: 'audio/mpeg',
                      data: 'AA==',
                      final: false,
                    },
                  }),
                );
                controller.enqueue(
                  encode(null, {
                    type: 'speech-chunk',
                    payload: {
                      type: 'speech-chunk',
                      index: 1,
                      mimeType: '',
                      data: '',
                      final: true,
                    },
                  }),
                );
                controller.enqueue(
                  encode(2, {
                    type: 'generation.committed',
                    payload: {
                      type: 'generation.committed',
                      message: { content: 'Spoken answer', reasoning: null },
                    },
                  }),
                );
                controller.close();
              };
            },
          }),
          { headers: { 'content-type': 'text/event-stream' } },
        );
      }),
      http.post(
        'https://api.test/api/chats/chat-1/generations/:id/speech-heard',
        async ({ request }) => {
          reports.push(await request.json());
          return HttpResponse.json({});
        },
      ),
    );
    try {
      renderChat();
      fireEvent.click(screen.getByRole('button', { name: 'Start voice input' }));
      Recognition.instances.at(-1)?.onresult?.({
        results: [{ 0: { transcript: 'Hello' }, isFinal: true }],
      });
      fireEvent.click(screen.getByRole('button', { name: 'Stop recording and send' }));
      expect(await screen.findByText('Thinking…')).toBeDefined();
      expect(screen.getByLabelText('Voice orb: thinking')).toBeDefined();
      sendSpeech();
      await screen.findByText('Spoken answer');
      expect(await screen.findByText('Speaking…')).toBeDefined();
      expect(screen.getByLabelText('Voice orb: speaking')).toBeDefined();
      const stopAudio = await screen.findByRole('button', { name: 'Stop audio' });
      fireEvent.click(stopAudio);
      await waitFor(() =>
        expect(reports).toEqual([
          { generatedClips: 1, heardClips: 0, heardToEnd: false, reason: 'stopped' },
        ]),
      );
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Start voice input' })).toBeDefined(),
      );
      expect(screen.queryByLabelText('Voice orb: speaking')).toBeNull();
    } finally {
      play.mockRestore();
      pause.mockRestore();
    }
  });

  it('feeds the listening orb from the microphone stream and releases it on cancel', async () => {
    installRecognition();
    const stopTrack = vi.fn();
    const getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] });
    const originalMedia = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
    const originalAudioContext = window.AudioContext;
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });
    class FakeAudioContext {
      state = 'running';
      sampleRate = 48000;
      destination = {};
      resume = vi.fn().mockResolvedValue(undefined);
      close = vi.fn().mockResolvedValue(undefined);
      createMediaStreamSource() {
        return { connect: vi.fn() };
      }
      createAnalyser() {
        return {
          fftSize: 2048,
          smoothingTimeConstant: 0,
          minDecibels: -120,
          maxDecibels: 0,
          frequencyBinCount: 1024,
          connect: vi.fn(),
          getFloatFrequencyData: (data: Float32Array) => data.fill(-30),
        };
      }
      createGain() {
        return { gain: { value: 1 }, connect: vi.fn() };
      }
    }
    vi.stubGlobal('AudioContext', FakeAudioContext);
    try {
      renderChat();
      fireEvent.click(screen.getByRole('button', { name: 'Start voice input' }));
      await waitFor(() => expect(getUserMedia).toHaveBeenCalledWith({ audio: true }));
      fireEvent.click(screen.getByRole('button', { name: 'Cancel recording' }));
      await waitFor(() => expect(stopTrack).toHaveBeenCalled());
    } finally {
      if (originalMedia) Object.defineProperty(navigator, 'mediaDevices', originalMedia);
      else Reflect.deleteProperty(navigator, 'mediaDevices');
      window.AudioContext = originalAudioContext;
    }
  });

  it('reports denied microphone permission and no speech without sending', async () => {
    const Recognition = installRecognition();
    renderChat();
    fireEvent.click(screen.getByRole('button', { name: 'Start voice input' }));
    Recognition.instances.at(-1)?.onerror?.({ error: 'not-allowed' });
    Recognition.instances.at(-1)?.onend?.();
    expect((await screen.findByRole('alert')).textContent).toContain('permission was denied');
    expect(screen.getByRole('button', { name: 'Start voice input' })).toBeDefined();
    expect(requests).toEqual([]);

    cleanup();
    installRecognition();
    renderChat();
    fireEvent.click(screen.getByRole('button', { name: 'Start voice input' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stop recording and send' }));
    expect((await screen.findByRole('alert')).textContent).toContain('No speech was recognized');
    expect(requests).toEqual([]);
  });

  it('shows an error when speech recognition cannot be constructed or started', async () => {
    installRecognition({ failConstruct: true });
    renderChat();
    fireEvent.click(screen.getByRole('button', { name: 'Start voice input' }));
    expect((await screen.findByRole('alert')).textContent).toContain('unavailable');
    expect(requests).toEqual([]);

    cleanup();
    installRecognition({ failStart: true });
    renderChat();
    fireEvent.click(screen.getByRole('button', { name: 'Start voice input' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Could not start');
    expect(
      screen.getByRole('button', { name: 'Start voice input' }).getAttribute('aria-pressed'),
    ).toBe('false');
    expect(requests).toEqual([]);
  });

  it('drops an abandoned clip when the provider retries and reports the retried reply', async () => {
    const Recognition = installRecognition();
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    const reports: unknown[] = [];
    server.use(
      http.post('https://api.test/api/chats/start-stream', async ({ request }) => {
        const { generationId } = z.object({ generationId: z.string() }).parse(await request.json());
        return encodeEvents(generationId, [
          {
            sequence: 1,
            type: 'generation.accepted',
            payload: { type: 'generation.accepted', chatId: 'chat-1' },
          },
          {
            sequence: null,
            type: 'speech-chunk',
            payload: {
              type: 'speech-chunk',
              index: 0,
              mimeType: 'audio/mpeg',
              data: 'T0xE',
              final: false,
            },
          },
          {
            sequence: 2,
            type: 'generation.retry_scheduled',
            payload: { type: 'generation.retry_scheduled', attempt: 1, maxAttempts: 3 },
          },
          {
            sequence: null,
            type: 'speech-chunk',
            payload: {
              type: 'speech-chunk',
              index: 0,
              mimeType: 'audio/mpeg',
              data: 'TkVX',
              final: false,
            },
          },
          {
            sequence: null,
            type: 'speech-chunk',
            payload: { type: 'speech-chunk', index: 1, mimeType: '', data: '', final: true },
          },
          {
            sequence: 3,
            type: 'generation.committed',
            payload: {
              type: 'generation.committed',
              message: { content: 'Retried answer', reasoning: null },
            },
          },
        ]);
      }),
      http.post(
        'https://api.test/api/chats/chat-1/generations/:id/speech-heard',
        async ({ request }) => {
          reports.push(await request.json());
          return HttpResponse.json({});
        },
      ),
    );
    try {
      renderChat();
      fireEvent.click(screen.getByRole('button', { name: 'Start voice input' }));
      Recognition.instances
        .at(-1)
        ?.onresult?.({ results: [{ 0: { transcript: 'Hello' }, isFinal: true }] });
      fireEvent.click(screen.getByRole('button', { name: 'Stop recording and send' }));
      await screen.findByText('Retried answer');
      const audio = screen.getByLabelText('Spoken response');
      expect(audio.getAttribute('src')).toBe('data:audio/mpeg;base64,TkVX');
      expect(pause).toHaveBeenCalled();
      fireEvent.ended(audio);
      await waitFor(() =>
        expect(reports).toEqual([
          { generatedClips: 1, heardClips: 1, heardToEnd: true, reason: 'finished' },
        ]),
      );
    } finally {
      play.mockRestore();
      pause.mockRestore();
    }
  });

  it('stops spoken playback and reports a cancellation when the turn is stopped', async () => {
    const Recognition = installRecognition();
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    const reports: unknown[] = [];
    const cancelled: string[] = [];
    server.use(
      http.post('https://api.test/api/chats/start-stream', async ({ request }) => {
        const { generationId } = z.object({ generationId: z.string() }).parse(await request.json());
        const encode = (sequence: number | null, payload: object) =>
          new TextEncoder().encode(
            `data: ${JSON.stringify({ version: 1, generationId, sequence, ...payload })}\n\n`,
          );
        return new HttpResponse(
          new ReadableStream({
            start(controller) {
              controller.enqueue(
                encode(1, {
                  type: 'generation.accepted',
                  payload: { type: 'generation.accepted', chatId: 'chat-1' },
                }),
              );
              controller.enqueue(
                encode(null, {
                  type: 'speech-chunk',
                  payload: {
                    type: 'speech-chunk',
                    index: 0,
                    mimeType: 'audio/mpeg',
                    data: 'AA==',
                    final: false,
                  },
                }),
              );
            },
          }),
          { headers: { 'content-type': 'text/event-stream' } },
        );
      }),
      http.post('https://api.test/api/chats/chat-1/generations/:id/cancel', ({ params }) => {
        cancelled.push(String(params.id));
        return HttpResponse.json({});
      }),
      http.post(
        'https://api.test/api/chats/chat-1/generations/:id/speech-heard',
        async ({ request }) => {
          reports.push(await request.json());
          return HttpResponse.json({});
        },
      ),
    );
    try {
      renderChat();
      fireEvent.click(screen.getByRole('button', { name: 'Start voice input' }));
      Recognition.instances
        .at(-1)
        ?.onresult?.({ results: [{ 0: { transcript: 'Hello' }, isFinal: true }] });
      fireEvent.click(screen.getByRole('button', { name: 'Stop recording and send' }));
      await waitFor(() =>
        expect(screen.getByLabelText('Spoken response').getAttribute('src')).toBe(
          'data:audio/mpeg;base64,AA==',
        ),
      );
      fireEvent.click(await screen.findByRole('button', { name: 'Stop' }));
      await waitFor(() =>
        expect(reports).toEqual([
          { generatedClips: 1, heardClips: 0, heardToEnd: false, reason: 'cancelled' },
        ]),
      );
      expect(pause).toHaveBeenCalled();
      await waitFor(() => expect(cancelled).toHaveLength(1));
    } finally {
      play.mockRestore();
      pause.mockRestore();
    }
  });

  it('stops playing the previous reply when a new message is sent', async () => {
    const Recognition = installRecognition();
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    const reports: unknown[] = [];
    server.use(
      http.post('https://api.test/api/chats/start-stream', async ({ request }) => {
        const { generationId } = z.object({ generationId: z.string() }).parse(await request.json());
        return encodeEvents(generationId, [
          {
            sequence: 1,
            type: 'generation.accepted',
            payload: { type: 'generation.accepted', chatId: 'chat-1' },
          },
          {
            sequence: null,
            type: 'speech-chunk',
            payload: {
              type: 'speech-chunk',
              index: 0,
              mimeType: 'audio/mpeg',
              data: 'AA==',
              final: false,
            },
          },
          {
            sequence: null,
            type: 'speech-chunk',
            payload: { type: 'speech-chunk', index: 1, mimeType: '', data: '', final: true },
          },
          {
            sequence: 2,
            type: 'generation.committed',
            payload: {
              type: 'generation.committed',
              message: { content: 'Spoken answer', reasoning: null },
            },
          },
        ]);
      }),
      http.post(
        'https://api.test/api/chats/chat-1/generations/:id/speech-heard',
        async ({ request }) => {
          reports.push(await request.json());
          return HttpResponse.json({});
        },
      ),
    );
    try {
      renderChat();
      fireEvent.click(screen.getByRole('button', { name: 'Start voice input' }));
      Recognition.instances
        .at(-1)
        ?.onresult?.({ results: [{ 0: { transcript: 'Hello' }, isFinal: true }] });
      fireEvent.click(screen.getByRole('button', { name: 'Stop recording and send' }));
      await screen.findByText('Spoken answer');
      await waitFor(() =>
        expect(screen.getByLabelText('Spoken response').getAttribute('src')).toBe(
          'data:audio/mpeg;base64,AA==',
        ),
      );
      fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Next' } });
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      await screen.findByText('Second answer');
      await waitFor(() =>
        expect(reports).toEqual([
          { generatedClips: 1, heardClips: 0, heardToEnd: false, reason: 'replaced' },
        ]),
      );
      expect(pause).toHaveBeenCalled();
      expect(screen.queryByLabelText('Voice orb: speaking')).toBeNull();
    } finally {
      play.mockRestore();
      pause.mockRestore();
    }
  });

  it('restores historical attachments and associates tool results with their calls', async () => {
    server.use(
      http.get('https://api.test/api/chats', () =>
        HttpResponse.json({ items: [{ id: 'chat-1', title: 'Saved media' }], nextCursor: null }),
      ),
      http.get('https://api.test/api/chats/chat-1/messages', () =>
        HttpResponse.json([
          {
            id: 'm1',
            role: 'user',
            content: 'Look at these',
            files: [
              {
                type: 'image',
                url: 'https://files.test/photo.png',
                filename: 'Photo',
                mimeType: 'image/png',
              },
              {
                type: 'audio',
                url: 'https://files.test/recording.mp3',
                filename: 'Recording',
                mimeType: 'audio/mpeg',
              },
              {
                type: 'file',
                url: 'https://files.test/report.pdf',
                filename: 'Report.pdf',
                mimeType: 'application/pdf',
              },
              { type: 'file', url: 'javascript:alert(1)', filename: 'Unsafe' },
            ],
            toolCalls: null,
          },
          {
            id: 'm2',
            role: 'assistant',
            content: 'Done',
            files: null,
            toolCalls: [
              {
                type: 'tool-call',
                toolCallId: 'call-1',
                toolName: 'lookup',
                args: { query: 'hello' },
                executionStatus: 'completed',
              },
              {
                type: 'tool-call',
                toolCallId: 'call-2',
                toolName: 'failed_lookup',
                args: {},
                executionStatus: 'failed',
              },
            ],
            toolResults: [
              {
                callId: 'call-2',
                toolName: 'failed_lookup',
                content: 'Service unavailable',
                error: true,
              },
              { callId: 'call-1', toolName: 'lookup', content: 'Found result', error: false },
            ],
          },
        ]),
      ),
    );
    renderChat();
    openConversations();
    fireEvent.click(await screen.findByRole('button', { name: 'Saved media' }));
    expect((await screen.findByRole('img', { name: 'Photo' })).getAttribute('src')).toBe(
      'https://files.test/photo.png',
    );
    expect(
      screen.getByText('Recording').parentElement?.querySelector('audio')?.getAttribute('src'),
    ).toBe('https://files.test/recording.mp3');
    expect(screen.getByRole('link', { name: 'Report.pdf' }).getAttribute('href')).toBe(
      'https://files.test/report.pdf',
    );
    expect(screen.getByText('Attachment unavailable: Unsafe')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: /Used tool.*lookup/ }));
    expect(await screen.findByText('Found result')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: /Tool failed.*failed_lookup/ }));
    expect(await screen.findByText('Service unavailable')).toBeDefined();
  });

  it('renders saved reply cards under the assistant message', async () => {
    server.use(
      http.get('https://api.test/api/chats', () =>
        HttpResponse.json({ items: [{ id: 'chat-1', title: 'Money chat' }], nextCursor: null }),
      ),
      http.get('https://api.test/api/chats/chat-1/messages', () =>
        HttpResponse.json([
          { id: 'm1', role: 'user', content: 'What did I spend?', toolCalls: null },
          {
            id: 'm2',
            role: 'assistant',
            content: 'Here is your spending snapshot.',
            toolCalls: null,
            blocks: [groceries, spendingChart],
          },
        ]),
      ),
    );
    renderChat();
    openConversations();
    fireEvent.click(await screen.findByRole('button', { name: 'Money chat' }));
    expect(await screen.findByRole('heading', { name: 'Groceries' })).toBeDefined();
    expect(
      within(screen.getByRole('region', { name: 'Groceries' })).getByText('$412.08'),
    ).toBeDefined();
    expect(screen.getByRole('heading', { name: 'Spending by category' })).toBeDefined();
    expect(screen.getByText('$1,450.00')).toBeDefined();
  });

  it('refreshes reply cards after a live reply with tool calls', async () => {
    let messageReads = 0;
    server.use(
      http.post('https://api.test/api/chats/start-stream', async ({ request }) => {
        const { generationId } = z.object({ generationId: z.string() }).parse(await request.json());
        const events = [
          {
            version: 1,
            generationId,
            sequence: 1,
            type: 'generation.accepted',
            payload: { type: 'generation.accepted', chatId: 'chat-1' },
          },
          {
            version: 1,
            generationId,
            sequence: 2,
            type: 'tool.requested',
            payload: {
              type: 'tool.requested',
              call: {
                id: 'call-spending',
                name: 'finance_spending_by_category',
                arguments: '{}',
                iteration: 0,
                turnId: 'turn-1',
              },
            },
          },
          {
            version: 1,
            generationId,
            sequence: 3,
            type: 'tool.completed',
            payload: {
              type: 'tool.completed',
              result: {
                callId: 'call-spending',
                toolName: 'finance_spending_by_category',
                content: '{"shownToUser":"card"}',
                error: false,
              },
            },
          },
          {
            version: 1,
            generationId,
            sequence: null,
            type: 'text-delta',
            payload: { type: 'text-delta', text: 'Here is your spending.' },
          },
          {
            version: 1,
            generationId,
            sequence: 4,
            type: 'generation.committed',
            payload: {
              type: 'generation.committed',
              message: { content: 'Here is your spending.', reasoning: null },
            },
          },
        ];
        return new HttpResponse(
          events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''),
          { headers: { 'content-type': 'text/event-stream' } },
        );
      }),
      http.get('https://api.test/api/chats/chat-1/messages', () => {
        messageReads += 1;
        return HttpResponse.json([
          { id: 'm1', role: 'user', content: 'Groceries?', toolCalls: null },
          {
            id: 'm2',
            role: 'assistant',
            content: 'Here is your spending.',
            toolCalls: [
              {
                type: 'tool-call',
                toolCallId: 'call-spending',
                toolName: 'finance_spending_by_category',
                args: {},
                executionStatus: 'completed',
              },
            ],
            blocks: [{ ...groceries, source: { toolCallId: 'call-spending' } }],
          },
        ]);
      }),
    );
    renderChat();
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Groceries?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Here is your spending.')).toBeDefined();
    await waitFor(() => expect(messageReads).toBeGreaterThan(0));
    expect(await screen.findByRole('heading', { name: 'Groceries' })).toBeDefined();
    expect(
      within(screen.getByRole('region', { name: 'Groceries' })).getByText('$412.08'),
    ).toBeDefined();
  });

  it('shows a designed loading state that animates into the error state, then retries', async () => {
    let attempts = 0;
    let releaseMessages: () => void = () => {};
    const messagesGate = new Promise<void>((resolve) => {
      releaseMessages = resolve;
    });
    server.use(
      http.get('https://api.test/api/chats', () =>
        HttpResponse.json({ items: [{ id: 'chat-1', title: 'Broken chat' }], nextCursor: null }),
      ),
      http.get('https://api.test/api/chats/chat-1/messages', async () => {
        attempts += 1;
        if (attempts === 1) {
          await messagesGate;
          return new HttpResponse(null, { status: 500 });
        }
        return HttpResponse.json([
          { id: 'm1', role: 'user', content: 'Recovered message', toolCalls: null },
        ]);
      }),
    );
    renderChat();
    openConversations();
    fireEvent.click(await screen.findByRole('button', { name: 'Broken chat' }));
    const loading = await screen.findByRole('status');
    expect(loading.textContent).toContain('Loading this conversation');
    expect(loading.className).toContain('chat-state-enter');
    expect(loading.querySelector('.chat-state-orbit')).not.toBeNull();
    releaseMessages();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Couldn’t load this conversation');
    expect(alert.textContent).toContain('Try again');
    const svg = alert.querySelector('svg');
    expect(svg?.getAttribute('aria-hidden')).toBe('true');
    expect(alert.querySelector('.chat-state-orbit')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Recovered message')).toBeDefined();
    expect(attempts).toBe(2);
  });

  it('shows the shared loading art in the conversation list until it resolves', async () => {
    let releaseList: () => void = () => {};
    const listGate = new Promise<void>((resolve) => {
      releaseList = resolve;
    });
    server.use(
      http.get('https://api.test/api/chats', async () => {
        await listGate;
        return HttpResponse.json({
          items: [{ id: 'chat-1', title: 'Loaded chat' }],
          nextCursor: null,
        });
      }),
    );
    renderChat();
    openConversations();
    const loading = await screen.findByText('Loading conversations…');
    expect(loading.parentElement?.querySelector('.chat-state-orbit')).not.toBeNull();
    releaseList();
    expect(await screen.findByRole('button', { name: 'Loaded chat' })).toBeDefined();
  });

  it('shows pinned conversations and lets them be unpinned and pinned from the sidebar', async () => {
    const pinRequests: unknown[] = [];
    let pinned = true;
    server.use(
      http.get('https://api.test/api/chats', () =>
        HttpResponse.json({
          items: [
            { id: 'chat-pinned', title: 'Pinned chat', updatedAt: '2026-01-01T00:00:00.000Z' },
            { id: 'chat-other', title: 'Other chat', updatedAt: '2026-01-01T00:00:00.000Z' },
          ],
          nextCursor: null,
        }),
      ),
      http.get('https://api.test/api/inbox/sidebar', () =>
        HttpResponse.json({
          pinned: pinned
            ? [
                {
                  kind: 'chat',
                  id: 'chat-pinned',
                  title: 'Pinned chat',
                  updatedAt: '2026-01-01T00:00:00.000Z',
                },
              ]
            : [],
          chats: [],
          notes: [],
        }),
      ),
      http.post('https://api.test/api/inbox/pin', async ({ request }) => {
        const body = z
          .object({ kind: z.literal('chat'), id: z.string(), pinned: z.boolean() })
          .parse(await request.json());
        pinRequests.push(body);
        pinned = body.pinned;
        return HttpResponse.json(body);
      }),
    );
    renderChat();
    openConversations();

    expect(await screen.findByRole('button', { name: 'Unpin Pinned chat' })).toBeDefined();
    expect(screen.getAllByRole('button', { name: 'Pinned chat' })).toHaveLength(1);
    expect(screen.getByText('Pinned')).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Unpin Pinned chat' }));
    await waitFor(() =>
      expect(pinRequests).toEqual([{ kind: 'chat', id: 'chat-pinned', pinned: false }]),
    );
    expect(await screen.findByRole('button', { name: 'Pin Pinned chat' })).toBeDefined();
    await waitFor(() => expect(screen.queryByText('Pinned')).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'Pin Pinned chat' }));
    await waitFor(() =>
      expect(pinRequests).toEqual([
        { kind: 'chat', id: 'chat-pinned', pinned: false },
        { kind: 'chat', id: 'chat-pinned', pinned: true },
      ]),
    );
    expect(await screen.findByRole('button', { name: 'Unpin Pinned chat' })).toBeDefined();
    expect(screen.getByText('Pinned')).toBeDefined();
  });

  it('reopens a saved conversation and sends its follow-up to the same chat', async () => {
    server.use(
      http.get('https://api.test/api/chats', () =>
        HttpResponse.json({ items: [{ id: 'chat-1', title: 'Earlier chat' }], nextCursor: null }),
      ),
      http.get('https://api.test/api/chats/chat-1/messages', () =>
        HttpResponse.json([
          { id: 'm1', role: 'user', content: 'Previous question', toolCalls: null },
          { id: 'm2', role: 'assistant', content: '**Previous answer**', toolCalls: null },
        ]),
      ),
    );
    renderChat();
    openConversations();
    fireEvent.click(await screen.findByRole('button', { name: 'Earlier chat' }));
    expect(await screen.findByText('Previous question')).toBeDefined();
    expect((await screen.findByText('Previous answer')).tagName).toBe('STRONG');
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Follow up' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByText('Second answer');
    expect(requests).toEqual([{ path: 'follow-up', message: 'Follow up' }]);
    openConversations();
    fireEvent.click(screen.getByRole('button', { name: /New/ }));
    expect(screen.queryByText('Previous question')).toBeNull();
  });

  it('streams a reply and sends a follow-up to the same conversation', async () => {
    renderChat();
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByText('First answer');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Start voice input' })).toBeDefined(),
    );
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Again' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByText('Second answer');
    expect(requests).toEqual([
      { path: 'start', message: 'Hello' },
      { path: 'follow-up', message: 'Again' },
    ]);
  });

  it('renders assistant Markdown while preserving user text', async () => {
    server.use(
      http.post('https://api.test/api/chats/start-stream', async ({ request }) => {
        const { generationId } = z.object({ generationId: z.string() }).parse(await request.json());
        const markdown =
          '# Summary\n\n**Total**\n\n- Apples\n- Oranges\n\n[Details](https://example.com)\n\n| Item | Count |\n| --- | --- |\n| Apples | 2 |\n\n~~Old~~\n\n[Unsafe](javascript:alert(1))\n\n```js\nconst x = 1;\n```\n\n```unknown-language\nraw sample\n```\n\n```\nplain code\n```\n\nInline `value` only.';
        const events = [
          {
            version: 1,
            generationId,
            sequence: 1,
            type: 'text-delta',
            payload: { type: 'text-delta', text: markdown },
          },
          {
            version: 1,
            generationId,
            sequence: 2,
            type: 'generation.committed',
            payload: {
              type: 'generation.committed',
              message: { content: markdown, reasoning: null },
            },
          },
        ];
        return new HttpResponse(
          events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''),
          { headers: { 'content-type': 'text/event-stream' } },
        );
      }),
    );
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    renderChat();
    fireEvent.change(screen.getByLabelText('Message'), {
      target: { value: '**my literal text**' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByRole('heading', { name: 'Summary' });
    expect(screen.getByText('Total').tagName).toBe('STRONG');
    expect(screen.getByRole('list').querySelectorAll('li')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Details' }).getAttribute('href')).toBe(
      'https://example.com',
    );
    expect(screen.getByRole('table')).toBeDefined();
    expect(screen.getByText('Old').tagName).toBe('DEL');
    expect(screen.getByText('Unsafe').getAttribute('href')).not.toContain('javascript:');
    const code = document.querySelector('.chat-markdown pre code');
    expect(code?.textContent).toContain('const x = 1;');
    expect(code?.querySelector('.hljs-keyword')?.textContent).toBe('const');
    const copyButtons = screen.getAllByRole('button', { name: 'Copy code' });
    expect(copyButtons).toHaveLength(3);
    expect(document.querySelectorAll('.chat-markdown pre code')[1]?.textContent).toContain(
      'raw sample',
    );
    expect(document.querySelectorAll('.chat-markdown pre code')[2]?.textContent).toContain(
      'plain code',
    );
    fireEvent.click(copyButtons[0]);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('const x = 1;\n'));
    expect(await screen.findByText('Copied')).toBeDefined();
    expect(screen.getByText('**my literal text**')).toBeDefined();
  });

  it('copies message text from a message action with feedback', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    renderChat();
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByText('First answer');

    const copyButtons = await screen.findAllByRole('button', { name: 'Copy message' });
    expect(copyButtons).toHaveLength(2);
    fireEvent.click(copyButtons[1]!);

    await waitFor(() => expect(writeText).toHaveBeenCalledWith('First answer'));
    expect(await screen.findByText('Copied')).toBeDefined();
  });

  it('reports clipboard failures', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error('Clipboard unavailable')) },
    });
    render(<CodeHeader language="js" code="const x = 1;" />);
    fireEvent.click(screen.getByRole('button', { name: 'Copy code' }));
    expect(await screen.findByText('Copy failed')).toBeDefined();
  });

  it('renders assistant-ui tool details and the finished response', async () => {
    server.use(
      http.post('https://api.test/api/chats/start-stream', async ({ request }) => {
        const { generationId } = z.object({ generationId: z.string() }).parse(await request.json());
        const events = [
          {
            version: 1,
            generationId,
            sequence: 1,
            type: 'generation.accepted',
            payload: { type: 'generation.accepted', chatId: 'chat-1' },
          },
          {
            version: 1,
            generationId,
            sequence: 2,
            type: 'tool.requested',
            payload: {
              type: 'tool.requested',
              call: {
                id: 'call-1',
                name: 'finance_spending_by_category',
                arguments: '{"category":"groceries"}',
                iteration: 0,
                turnId: 'turn-1',
              },
            },
          },
          {
            version: 1,
            generationId,
            sequence: 3,
            type: 'tool.completed',
            payload: {
              type: 'tool.completed',
              result: {
                callId: 'call-1',
                toolName: 'finance_spending_by_category',
                content: 'Found transactions',
                error: false,
              },
            },
          },
          {
            version: 1,
            generationId,
            sequence: 4,
            type: 'generation.committed',
            payload: {
              type: 'generation.committed',
              message: { content: 'Here is the total', reasoning: null },
            },
          },
        ];
        return new HttpResponse(
          events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''),
          { headers: { 'content-type': 'text/event-stream' } },
        );
      }),
    );
    renderChat();
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Groceries?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByText('Here is the total');
    const tool = screen.getByRole('button', { name: /Used tool.*finance_spending_by_category/ });
    fireEvent.click(tool);
    expect(await screen.findByText('Found transactions')).toBeDefined();
    expect(screen.getByText('{"category":"groceries"}')).toBeDefined();
  });

  it('asks for approval before running a confirmation-required tool and continues after approving', async () => {
    let generationId = '';
    const responses: unknown[] = [];
    server.use(
      http.post('https://api.test/api/chats/start-stream', async ({ request }) => {
        const body = z.object({ generationId: z.string() }).parse(await request.json());
        generationId = body.generationId;
        const call = {
          id: 'call-1',
          name: 'places_remove_from_list',
          arguments: '{"listId":"list-1","placeId":"place-1"}',
          iteration: 0,
          turnId: 'turn-1',
          messageId: 'assistant-1',
        };
        return encodeEvents(generationId, [
          {
            sequence: 1,
            type: 'generation.accepted',
            payload: { type: 'generation.accepted', chatId: 'chat-1' },
          },
          { sequence: 2, type: 'tool.requested', payload: { type: 'tool.requested', call } },
          {
            sequence: 3,
            type: 'confirmation.required',
            payload: { type: 'confirmation.required', call },
          },
          {
            sequence: 4,
            type: 'confirmation.required',
            payload: {
              type: 'confirmation.required',
              call: { ...call, preview: { place: 'Louvre Museum', list: 'Two Weeks in Europe' } },
            },
          },
        ]);
      }),
      http.post(
        'https://api.test/api/chats/chat-1/messages/assistant-1/tool-calls/call-1/respond',
        async ({ request }) => {
          responses.push(await request.json());
          return encodeEvents(generationId, [
            {
              sequence: 4,
              type: 'tool.completed',
              payload: {
                type: 'tool.completed',
                result: {
                  callId: 'call-1',
                  toolName: 'places_remove_from_list',
                  content: '{"removed":true}',
                  error: false,
                },
              },
            },
            {
              sequence: 5,
              type: 'generation.committed',
              payload: {
                type: 'generation.committed',
                message: { content: 'Removed the Louvre Museum.', reasoning: null },
              },
            },
          ]);
        },
      ),
    );
    renderChat();
    fireEvent.change(screen.getByLabelText('Message'), {
      target: { value: 'Remove the Louvre Museum' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Approval required')).toBeDefined();
    expect(screen.getByText('Louvre Museum')).toBeDefined();
    expect(screen.getByText('Two Weeks in Europe')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(responses).toEqual([{ approved: true }]));
    expect(await screen.findByText('Removed the Louvre Museum.')).toBeDefined();
    expect(screen.queryByText('Approval required')).toBeNull();
  });

  it('answers a saved pending tool call and reloads the updated reply', async () => {
    let answered = false;
    const responses: unknown[] = [];
    server.use(
      http.get('https://api.test/api/chats', () =>
        HttpResponse.json({ items: [{ id: 'chat-1', title: 'Europe trip' }], nextCursor: null }),
      ),
      http.get('https://api.test/api/chats/chat-1/messages', () =>
        HttpResponse.json(
          answered
            ? [
                { id: 'u1', role: 'user', content: 'Remove the Louvre', toolCalls: null },
                {
                  id: 'assistant-1',
                  role: 'assistant',
                  content: 'Removed the Louvre Museum.',
                  toolCalls: [
                    {
                      type: 'tool-call',
                      toolCallId: 'call-1',
                      toolName: 'places_remove_from_list',
                      args: { listId: 'list-1', placeId: 'place-1' },
                      confirmationStatus: 'approved',
                      executionStatus: 'completed',
                      preview: { place: 'Louvre Museum', list: 'Two Weeks in Europe' },
                    },
                  ],
                },
              ]
            : [
                { id: 'u1', role: 'user', content: 'Remove the Louvre', toolCalls: null },
                {
                  id: 'assistant-1',
                  role: 'assistant',
                  content: 'I need approval first.',
                  toolCalls: [
                    {
                      type: 'tool-call',
                      toolCallId: 'call-1',
                      toolName: 'places_remove_from_list',
                      args: { listId: 'list-1', placeId: 'place-1' },
                      confirmationStatus: 'pending',
                      executionStatus: 'pending',
                      preview: { place: 'Louvre Museum', list: 'Two Weeks in Europe' },
                    },
                  ],
                },
              ],
        ),
      ),
      http.post(
        'https://api.test/api/chats/chat-1/messages/assistant-1/tool-calls/call-1/respond',
        async ({ request }) => {
          responses.push(await request.json());
          answered = true;
          return encodeEvents('generation-1', [
            {
              sequence: 1,
              type: 'generation.committed',
              payload: {
                type: 'generation.committed',
                message: { content: 'Removed the Louvre Museum.', reasoning: null },
              },
            },
          ]);
        },
      ),
    );
    renderChat();
    openConversations();
    fireEvent.click(await screen.findByRole('button', { name: 'Europe trip' }));
    expect(await screen.findByText('Approval required')).toBeDefined();
    expect(screen.getByText('Louvre Museum')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(responses).toEqual([{ approved: true }]));
    expect(await screen.findByText('Removed the Louvre Museum.')).toBeDefined();
    expect(screen.queryByText('Approval required')).toBeNull();
  });

  it('shows a running tool and marks a failed tool accurately', async () => {
    let finishTool = () => {};
    server.use(
      http.post('https://api.test/api/chats/start-stream', async ({ request }) => {
        const { generationId } = z.object({ generationId: z.string() }).parse(await request.json());
        const encode = (sequence: number, payload: object) =>
          new TextEncoder().encode(
            `data: ${JSON.stringify({ version: 1, generationId, sequence, ...payload })}\n\n`,
          );
        return new HttpResponse(
          new ReadableStream({
            start(controller) {
              controller.enqueue(
                encode(1, {
                  type: 'generation.accepted',
                  payload: { type: 'generation.accepted', chatId: 'chat-1' },
                }),
              );
              controller.enqueue(
                encode(2, {
                  type: 'tool.requested',
                  payload: {
                    type: 'tool.requested',
                    call: {
                      id: 'call-1',
                      name: 'finance_lookup',
                      arguments: '{}',
                      iteration: 0,
                      turnId: 'turn-1',
                    },
                  },
                }),
              );
              finishTool = () => {
                controller.enqueue(
                  encode(3, {
                    type: 'tool.failed',
                    payload: {
                      type: 'tool.failed',
                      result: {
                        callId: 'call-1',
                        toolName: 'finance_lookup',
                        content: 'Lookup failed',
                        error: true,
                      },
                    },
                  }),
                );
                controller.enqueue(
                  encode(4, {
                    type: 'generation.committed',
                    payload: {
                      type: 'generation.committed',
                      message: { content: 'Unable to look that up', reasoning: null },
                    },
                  }),
                );
                controller.close();
              };
            },
          }),
          { headers: { 'content-type': 'text/event-stream' } },
        );
      }),
    );
    renderChat();
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Look up spending' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByRole('button', { name: /Running tool.*finance_lookup/ });
    finishTool();
    await screen.findByText('Unable to look that up');
    fireEvent.click(screen.getByRole('button', { name: /Tool failed.*finance_lookup/ }));
    expect(await screen.findByText('Lookup failed')).toBeDefined();
  });

  it('shows an error when the backend rejects the message', async () => {
    server.use(
      http.post(
        'https://api.test/api/chats/start-stream',
        () => new HttpResponse(null, { status: 503 }),
      ),
    );
    renderChat();
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect((await screen.findByRole('alert')).textContent).toContain('503');
  });

  it('shows a safe explanation when the account usage limit is reached', async () => {
    server.use(
      http.post('https://api.test/api/chats/start-stream', () =>
        HttpResponse.json(
          { code: 'CHAT_USAGE_LIMIT', error: 'Your monthly chat message limit has been reached.' },
          { status: 403 },
        ),
      ),
    );
    renderChat();
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Your monthly chat message limit has been reached.',
    );
  });

  it('uploads an image from the composer and sends its file id with the message', async () => {
    const file = imageFile('photo.png', 'image/png');
    const uploadCalls = mockImageUpload(file);
    server.use(
      http.post('https://api.test/api/chats/start-stream', async ({ request }) => {
        const body = z
          .object({
            generationId: z.string(),
            message: z.string(),
            fileIds: z.array(z.string()).optional(),
          })
          .parse(await request.json());
        requests.push({
          path: 'start',
          message: body.message,
          ...(body.fileIds ? { fileIds: body.fileIds } : {}),
        });
        return stream(body.generationId, true);
      }),
    );
    renderChat();
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'What is this?' } });
    chooseImage(file);

    const preview = await screen.findByRole('img', { name: 'photo.png' });
    expect(preview.getAttribute('src')).toBe('https://files.test/photo.png');
    expect(screen.getByText('photo.png')).toBeDefined();
    expect(uploadCalls).toEqual({ intents: 1, puts: 1, completes: 1 });

    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('First answer')).toBeDefined();
    expect(requests).toEqual([
      { path: 'start', message: 'What is this?', fileIds: [TEST_IMAGE_ID] },
    ]);
    await waitFor(() => expect(screen.getAllByRole('img', { name: 'photo.png' })).toHaveLength(1));
  });

  it('sends an image-only message as a new chat', async () => {
    const file = imageFile('chart.webp', 'image/webp');
    mockImageUpload(file);
    server.use(
      http.post('https://api.test/api/chats/start-stream', async ({ request }) => {
        const body = z
          .object({
            generationId: z.string(),
            title: z.string(),
            message: z.string(),
            fileIds: z.array(z.string()).optional(),
          })
          .parse(await request.json());
        expect(body.title).toBe('Image chat');
        requests.push({
          path: 'start',
          message: body.message,
          ...(body.fileIds ? { fileIds: body.fileIds } : {}),
        });
        return stream(body.generationId, true);
      }),
    );
    renderChat();
    chooseImage(file);
    await screen.findByRole('img', { name: 'chart.webp' });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('First answer')).toBeDefined();
    expect(requests).toEqual([{ path: 'start', message: '', fileIds: [TEST_IMAGE_ID] }]);
  });

  it('removes a staged image and deletes its upload without sending', async () => {
    const file = imageFile('photo.png', 'image/png');
    mockImageUpload(file);
    const deleted: string[] = [];
    server.use(
      http.delete('https://api.test/api/files/:fileId', ({ params }) => {
        deleted.push(String(params.fileId));
        return HttpResponse.json({ success: true });
      }),
    );
    renderChat();
    chooseImage(file);
    await screen.findByRole('img', { name: 'photo.png' });
    fireEvent.click(screen.getByRole('button', { name: 'Remove photo.png' }));
    await waitFor(() => expect(screen.queryByRole('img', { name: 'photo.png' })).toBeNull());
    expect(screen.queryByText('photo.png')).toBeNull();
    await waitFor(() => expect(deleted).toEqual([TEST_IMAGE_ID]));
    expect(screen.getByRole('button', { name: 'Start voice input' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
    expect(requests).toEqual([]);
  });

  it('shows an upload error and refuses to send until the image is removed', async () => {
    const file = imageFile('photo.png', 'image/png');
    server.use(
      http.post('https://api.test/api/files/uploads', () =>
        HttpResponse.json({
          id: TEST_IMAGE_ID,
          method: 'PUT',
          uploadUrl: `https://storage.test/upload/${TEST_IMAGE_ID}`,
          headers: { 'content-type': 'image/png' },
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
        }),
      ),
      http.put(
        `https://storage.test/upload/${TEST_IMAGE_ID}`,
        () => new HttpResponse(null, { status: 500 }),
      ),
    );
    renderChat();
    chooseImage(file);
    expect(await screen.findByText('Upload failed (500)')).toBeDefined();
    expect(sendButton().disabled).toBe(true);
    expect(requests).toEqual([]);
  });

  it('shows the conversation cost from the chat menu and refreshes it after a reply completes', async () => {
    const user = userEvent.setup();
    let totalCostUsd = 0.0042;
    let requestCount = 1;
    server.use(
      http.get('https://api.test/api/chats/chat-1/usage', () =>
        HttpResponse.json({
          chatId: 'chat-1',
          requestCount,
          succeededCount: requestCount,
          failedCount: 0,
          usageAvailableCount: requestCount,
          promptTokens: 100 * requestCount,
          outputTokens: 50 * requestCount,
          totalTokens: 150 * requestCount,
          totalCostUsd,
          lastUsedAt: '2026-12-24T18:00:00.000Z',
          byModel: [
            {
              model: 'openai/gpt-6-luna',
              requestCount,
              promptTokens: 100 * requestCount,
              outputTokens: 50 * requestCount,
              totalTokens: 150 * requestCount,
              totalCostUsd,
            },
          ],
        }),
      ),
      http.post('https://api.test/api/chats/start-stream', async ({ request }) => {
        const body = z
          .object({
            generationId: z.string(),
            message: z.string(),
          })
          .parse(await request.json());
        requests.push({ path: 'start', message: body.message });
        totalCostUsd = 0.0042;
        return stream(body.generationId, true);
      }),
      http.post('https://api.test/api/chats/chat-1/stream', async ({ request }) => {
        const body = z
          .object({
            generationId: z.string(),
            message: z.string(),
          })
          .parse(await request.json());
        requests.push({ path: 'follow-up', message: body.message });
        totalCostUsd = 0.0084;
        requestCount = 2;
        return stream(body.generationId, false);
      }),
    );
    renderChat();
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Hello' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('First answer')).toBeDefined();

    await user.click(await screen.findByRole('button', { name: 'Conversation actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Cost' }));
    const firstDialog = await screen.findByRole('dialog', { name: 'Conversation cost' });
    await waitFor(() =>
      expect(within(firstDialog).getAllByText('$0.0042').length).toBeGreaterThan(0),
    );
    await user.click(within(firstDialog).getByRole('button', { name: 'Close' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Conversation cost' })).toBeNull(),
    );

    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Again' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Second answer')).toBeDefined();

    await user.click(screen.getByRole('button', { name: 'Conversation actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Cost' }));
    const secondDialog = await screen.findByRole('dialog', { name: 'Conversation cost' });
    await waitFor(() =>
      expect(within(secondDialog).getAllByText('$0.0084').length).toBeGreaterThan(0),
    );
    expect(within(secondDialog).getByText('openai/gpt-6-luna')).toBeDefined();
  });

  it('renames the active conversation from the chat menu', async () => {
    const user = userEvent.setup();
    const patches: unknown[] = [];
    server.use(
      http.get('https://api.test/api/chats', () =>
        HttpResponse.json({
          items: [{ id: 'chat-1', title: 'Old title', updatedAt: '2026-01-01T00:00:00.000Z' }],
          nextCursor: null,
        }),
      ),
      http.get('https://api.test/api/chats/chat-1/messages', () =>
        HttpResponse.json([{ id: 'm1', role: 'user', content: 'Old message', toolCalls: null }]),
      ),
      http.patch('https://api.test/api/chats/chat-1', async ({ request }) => {
        const body = z.object({ title: z.string() }).parse(await request.json());
        patches.push(body);
        return HttpResponse.json({ success: true });
      }),
    );
    renderChat();
    openConversations();
    await user.click(await screen.findByRole('button', { name: 'Old title' }));
    expect(await screen.findByText('Old message')).toBeDefined();

    await user.click(screen.getByRole('button', { name: 'Conversation actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Rename' }));
    const input = await screen.findByLabelText('Conversation title');
    expect(input instanceof HTMLInputElement && input.value).toBe('Old title');
    fireEvent.change(input, { target: { value: '  New title  ' } });
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(patches).toEqual([{ title: 'New title' }]));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Rename conversation' })).toBeNull(),
    );
    openConversations();
    expect(await screen.findByRole('button', { name: 'New title' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Old title' })).toBeNull();
  });

  it('deletes the active conversation from the chat menu', async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const archived: { id: string; body: unknown }[] = [];
    server.use(
      http.get('https://api.test/api/chats', () =>
        HttpResponse.json({
          items: [
            { id: 'chat-1', title: 'Old conversation', updatedAt: '2026-01-01T00:00:00.000Z' },
          ],
          nextCursor: null,
        }),
      ),
      http.get('https://api.test/api/chats/chat-1/messages', () =>
        HttpResponse.json([{ id: 'm1', role: 'user', content: 'Old message', toolCalls: null }]),
      ),
      http.post('https://api.test/api/chats/chat-1/archive', async ({ request }) => {
        archived.push({ id: 'chat-1', body: await request.json().catch(() => null) });
        return HttpResponse.json({
          id: 'chat-1',
          userId: 'user-1',
          title: 'Old conversation',
          archivedAt: new Date().toISOString(),
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        });
      }),
    );
    renderChat();
    openConversations();
    await user.click(await screen.findByRole('button', { name: 'Old conversation' }));
    expect(await screen.findByText('Old message')).toBeDefined();

    await user.click(screen.getByRole('button', { name: 'Conversation actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));

    expect(confirm).toHaveBeenCalledWith('Delete this conversation?');
    await waitFor(() => expect(archived).toHaveLength(1));
    expect(archived[0]?.id).toBe('chat-1');
    expect(await screen.findByText('What should we look at?')).toBeDefined();
    openConversations();
    expect(screen.queryByRole('button', { name: 'Old conversation' })).toBeNull();
    confirm.mockRestore();
  });

  it('rejects an oversized image before uploading', async () => {
    const file = imageFile('huge.png', 'image/png');
    Object.defineProperty(file, 'size', { configurable: true, value: 10 * 1024 * 1024 + 1 });
    let intentCalls = 0;
    server.use(
      http.post('https://api.test/api/files/uploads', () => {
        intentCalls += 1;
        return HttpResponse.json({});
      }),
    );
    renderChat();
    chooseImage(file);
    expect(await screen.findByText('Image must be 10 MB or smaller.')).toBeDefined();
    expect(intentCalls).toBe(0);
    expect(sendButton().disabled).toBe(true);
  });
});
