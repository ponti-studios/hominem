import groceries from '@hominem/chat/fixtures/blocks/groceries.json';
import spendingChart from '@hominem/chat/fixtures/blocks/spending-chart.json';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

const requests: { path: string; message: string }[] = [];
const server = setupServer(
  http.get('https://api.test/api/chats', () => HttpResponse.json({ items: [], nextCursor: null })),
  http.get('https://api.test/api/chats/:chatId/messages', () => HttpResponse.json([])),
  http.post('https://api.test/api/chats/start-stream', async ({ request }) => {
    const body = z
      .object({ generationId: z.string(), message: z.string() })
      .parse(await request.json());
    requests.push({ path: 'start', message: body.message });
    return stream(body.generationId, true);
  }),
  http.post('https://api.test/api/chats/chat-1/stream', async ({ request }) => {
    const body = z
      .object({ generationId: z.string(), message: z.string() })
      .parse(await request.json());
    requests.push({ path: 'follow-up', message: body.message });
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

function renderChat() {
  return render(
    <ChatShellProvider>
      <ChatSpike />
    </ChatShellProvider>,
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
    await waitFor(() => expect(screen.getByRole('button', { name: 'Send' })).toBeDefined());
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
});
