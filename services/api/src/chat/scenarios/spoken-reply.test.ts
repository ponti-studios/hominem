import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ChatApp, speechClips } from '../../testkit/chat-app';

const REPLY =
  'The first thing to know is that sleep matters a great deal. Second, keep a steady schedule every day. Third, avoid screens late at night.';

describe('a spoken reply', () => {
  let app: ChatApp;
  beforeAll(async () => {
    app = await ChatApp.create();
  });
  afterAll(async () => {
    await app.close();
  });

  it('sends the reply as ordered clips on the same stream, ending with a final marker', async () => {
    const { chat } = await app.seedChat();
    const result = await app.stream(`/${chat.id}/stream`, {
      message: `Tell me about sleep SCRIPT:SAY=${REPLY}`,
      responseModality: 'audio',
    });

    const clips = speechClips(result.live);
    expect(clips.length).toBeGreaterThan(1);
    expect(clips.map((clip) => clip.index)).toEqual(clips.map((_, index) => index));
    expect(clips.at(-1)?.final).toBe(true);
    expect(clips.slice(0, -1).every((clip) => !clip.final)).toBe(true);
    // Each clip voices its own sentences, and together they voice the whole reply in order.
    const spoken = clips
      .map((clip) => clip.text)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    expect(spoken).toBe(REPLY);
  });

  it('commits the message with one stored audio file that holds the whole reply', async () => {
    const { chat } = await app.seedChat();
    const result = await app.stream(`/${chat.id}/stream`, {
      message: `Tell me about sleep SCRIPT:SAY=${REPLY}`,
      responseModality: 'audio',
    });
    const committed = result.durable.find((event) => event.payload.type === 'generation.committed');
    expect(committed).toBeDefined();
    const assistant =
      committed?.payload.type === 'generation.committed' ? committed.payload.message : null;
    expect(assistant?.content).toBe(REPLY);
    expect(assistant?.files?.some((file) => file.type === 'audio')).toBe(true);
  });

  it('sends no clips for a text-only turn', async () => {
    const { chat } = await app.seedChat();
    const result = await app.stream(`/${chat.id}/stream`, {
      message: `Tell me about sleep SCRIPT:SAY=${REPLY}`,
    });
    expect(speechClips(result.live)).toEqual([]);
  });

  it('degrades to a text reply when the speech provider fails', async () => {
    const { chat } = await app.seedChat();
    const result = await app.stream(`/${chat.id}/stream`, {
      message: 'Say it SCRIPT:SAY=This sentence will not be spoken SCRIPT:TTS_FAIL.',
      responseModality: 'audio',
    });

    expect(result.state.phase).toBe('committed');
    expect(speechClips(result.live).filter((clip) => !clip.final)).toEqual([]);
    const committed = result.durable.find((event) => event.payload.type === 'generation.committed');
    const message =
      committed?.payload.type === 'generation.committed' ? committed.payload.message : null;
    expect(message?.content).toContain('This sentence will not be spoken');
    expect(message?.files?.some((file) => file.type === 'audio') ?? false).toBe(false);
  });

  it('speaks the reply of a brand-new chat too', async () => {
    const result = await app.stream('/start-stream', {
      title: 'Spoken from the start',
      message: `Hello SCRIPT:SAY=${REPLY}`,
      responseModality: 'audio',
    });
    expect(speechClips(result.live).length).toBeGreaterThan(1);
  });

  it('streams the stored reply of an owned message back as audio on demand', async () => {
    const { chat } = await app.seedChat();
    const result = await app.stream(`/${chat.id}/stream`, {
      message: 'Hello SCRIPT:SAY=Read this one aloud later.',
    });
    const committed = result.durable.find((event) => event.payload.type === 'generation.committed');
    const messageId =
      committed?.payload.type === 'generation.committed' ? committed.payload.message.id : null;

    const response = await app.get(`/${chat.id}/messages/${messageId}/speech`);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('audio/mpeg');
    expect(await response.text()).toContain('Read this one aloud later');
  });

  it("will not speak another user's message", async () => {
    const stranger = await ChatApp.other();
    try {
      const { chat, messages } = await app.seedChat([{ role: 'assistant', content: 'Private' }]);
      const response = await stranger.get(`/${chat.id}/messages/${messages[0]?.id}/speech`);
      expect(response.status).toBe(404);
    } finally {
      await stranger.close();
    }
  });
});
