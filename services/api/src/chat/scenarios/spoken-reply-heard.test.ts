import { randomUUID } from 'node:crypto';

import { ChatRepository, ChatSpeechRunRepository } from '@hominem/db/chats';
import { db } from '@hominem/db/core';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { processChatGenerationEffect } from '../../application/chat-generation-effects.service';
import { ChatApp, speechClips } from '../../testkit/chat-app';
import {
  heldSpokenAudioCount,
  HOLD_MS,
  rememberEarlyReport,
  resetSpokenAudioLedger,
  sweepSpokenAudio,
} from '../spoken-audio-ledger';
import { recordUnreported } from '../spoken-audio-sweeper';

const REPLY =
  'The first thing to know is that sleep matters a great deal. Second, keep a steady schedule every day. Third, avoid screens late at night.';

const outcomeSchema = z.object({ outcome: z.enum(['recorded', 'deferred']) });

describe('audio that is spoken live and then heard, or not', () => {
  let app: ChatApp;
  beforeAll(async () => {
    app = await ChatApp.create();
  });
  afterAll(async () => {
    await app.close();
  });
  afterEach(() => {
    resetSpokenAudioLedger();
  });

  async function speak(generationId: string = randomUUID()) {
    const { chat } = await app.seedChat();
    const result = await app.stream(`/${chat.id}/stream`, {
      generationId,
      message: `Tell me about sleep SCRIPT:SAY=${REPLY}`,
      responseModality: 'audio',
    });
    const committed = result.durable.find((event) => event.payload.type === 'generation.committed');
    if (committed?.payload.type !== 'generation.committed') throw new Error('Reply did not commit');
    const clips = speechClips(result.live).filter((clip) => !clip.final);
    return { chatId: chat.id, generationId, messageId: committed.payload.message.id, clips };
  }

  const report = (
    chatId: string,
    generationId: string,
    body: Record<string, unknown>,
    from: ChatApp = app,
  ) => from.send('POST', `/${chatId}/generations/${generationId}/speech-heard`, body);

  const audioOf = async (chatId: string, messageId: string) =>
    (await ChatRepository.getMessageById(db, chatId, messageId))?.files?.filter(
      (file) => file.type === 'audio',
    ) ?? [];

  const runOf = (messageId: string) =>
    ChatSpeechRunRepository.getLatestByMessageId(db, messageId, app.userId);

  // Puts a reply back where it stands when saving its run failed the first time: no run yet, and
  // the effect that writes it waiting to be tried again, `age` after the reply committed.
  async function saveRunAgain(generationId: string, messageId: string, age = 0) {
    await db.deleteFrom('app.chatSpeechRuns').where('messageId', '=', messageId).execute();
    const effect = await db
      .updateTable('app.chatGenerationEffects')
      .set({
        status: 'pending',
        nextAttemptAt: new Date(Date.now() - 1000),
        createdAt: new Date(Date.now() - age),
      })
      .where('generationId', '=', generationId)
      .where('effectType', '=', 'speech_run_persist')
      .returning('id')
      .executeTakeFirstOrThrow();
    return () => processChatGenerationEffect(effect.id);
  }

  it('marks a run saved after its hold ran out as never reported', async () => {
    const { generationId, messageId, clips } = await speak();
    const save = await saveRunAgain(generationId, messageId, HOLD_MS);
    resetSpokenAudioLedger();

    expect(await save()).toBe(true);
    expect(await runOf(messageId)).toMatchObject({
      heardStatus: 'unreported',
      unheardReason: 'no_report',
      generatedClipCount: clips.length,
      audioStored: false,
    });
  });

  it('leaves a run saved while its audio can still be reported on waiting', async () => {
    const { generationId, messageId } = await speak();
    const save = await saveRunAgain(generationId, messageId);

    expect(await save()).toBe(true);
    expect((await runOf(messageId))?.heardStatus).toBe('pending');
    expect(heldSpokenAudioCount()).toBe(1);
  });

  it('applies a report that arrived while the run was still unsaved', async () => {
    const { chatId, generationId, messageId, clips } = await speak();
    const save = await saveRunAgain(generationId, messageId);

    const response = await report(chatId, generationId, {
      generatedClips: clips.length,
      heardClips: clips.length,
      heardToEnd: true,
      reason: 'finished',
    });
    expect(outcomeSchema.parse(await response.json()).outcome).toBe('deferred');

    expect(await save()).toBe(true);
    expect(await runOf(messageId)).toMatchObject({ heardStatus: 'heard', audioStored: true });
    expect(await audioOf(chatId, messageId)).toHaveLength(1);
    expect(heldSpokenAudioCount()).toBe(0);
  });

  it('records the reply as waiting to be heard, with how many clips were made, and stores nothing', async () => {
    const { chatId, messageId, clips } = await speak();

    expect(await audioOf(chatId, messageId)).toEqual([]);
    expect(await runOf(messageId)).toMatchObject({
      heardStatus: 'pending',
      generatedClipCount: clips.length,
      heardClipCount: null,
      audioStored: false,
    });
    expect(heldSpokenAudioCount()).toBe(1);
  });

  it('stores the audio for replay once the whole reply was heard', async () => {
    const { chatId, generationId, messageId, clips } = await speak();

    const response = await report(chatId, generationId, {
      generatedClips: clips.length,
      heardClips: clips.length,
      heardToEnd: true,
      reason: 'finished',
    });

    expect(response.status).toBe(200);
    expect(outcomeSchema.parse(await response.json()).outcome).toBe('recorded');
    const audio = await audioOf(chatId, messageId);
    expect(audio).toHaveLength(1);
    expect(await runOf(messageId)).toMatchObject({
      heardStatus: 'heard',
      heardClipCount: clips.length,
      unheardReason: null,
      audioStored: true,
    });
    expect(heldSpokenAudioCount()).toBe(0);
  });

  it('stores nothing and records it as partly heard when the listener stopped partway', async () => {
    const { chatId, generationId, messageId, clips } = await speak();

    await report(chatId, generationId, {
      generatedClips: clips.length,
      heardClips: 1,
      heardToEnd: false,
      reason: 'stopped',
    });

    expect(await audioOf(chatId, messageId)).toEqual([]);
    expect(await runOf(messageId)).toMatchObject({
      heardStatus: 'partial',
      generatedClipCount: clips.length,
      heardClipCount: 1,
      unheardReason: 'stopped',
      audioStored: false,
    });
    expect(heldSpokenAudioCount()).toBe(0);
  });

  it('records a reply that was never heard at all', async () => {
    const { chatId, generationId, messageId, clips } = await speak();

    await report(chatId, generationId, {
      generatedClips: clips.length,
      heardClips: 0,
      heardToEnd: false,
      reason: 'replaced',
    });

    expect(await audioOf(chatId, messageId)).toEqual([]);
    expect(await runOf(messageId)).toMatchObject({
      heardStatus: 'unheard',
      heardClipCount: 0,
      unheardReason: 'replaced',
      audioStored: false,
    });
  });

  it('does not rewrite what was recorded when a second report comes', async () => {
    const { chatId, generationId, messageId, clips } = await speak();
    await report(chatId, generationId, {
      generatedClips: clips.length,
      heardClips: 1,
      heardToEnd: false,
      reason: 'stopped',
    });

    await report(chatId, generationId, {
      generatedClips: clips.length,
      heardClips: clips.length,
      heardToEnd: true,
      reason: 'finished',
    });

    expect(await runOf(messageId)).toMatchObject({ heardStatus: 'partial', audioStored: false });
    expect(await audioOf(chatId, messageId)).toEqual([]);
  });

  it('uses a report that came before the reply finished, so nothing is held or stored', async () => {
    const generationId = randomUUID();
    // The listener tapped stop while the reply was still being written.
    rememberEarlyReport(generationId, app.userId, {
      generatedClips: 2,
      heardClips: 1,
      heardToEnd: false,
      reason: 'stopped',
    });

    const { chatId, messageId } = await speak(generationId);

    expect(await audioOf(chatId, messageId)).toEqual([]);
    expect(await runOf(messageId)).toMatchObject({
      heardStatus: 'partial',
      heardClipCount: 1,
      unheardReason: 'stopped',
      audioStored: false,
    });
    expect(heldSpokenAudioCount()).toBe(0);
  });

  it('marks audio nobody ever reported on, and stores nothing for it', async () => {
    const { chatId, generationId, messageId } = await speak();

    await recordUnreported(sweepSpokenAudio(Date.now() + HOLD_MS + 1));

    expect(await runOf(messageId)).toMatchObject({
      heardStatus: 'unreported',
      unheardReason: 'no_report',
      audioStored: false,
    });
    expect(await audioOf(chatId, messageId)).toEqual([]);
    expect(heldSpokenAudioCount()).toBe(0);
    // A report that finally turns up cannot bring the audio back.
    await report(chatId, generationId, {
      generatedClips: 3,
      heardClips: 3,
      heardToEnd: true,
      reason: 'finished',
    });
    expect(await audioOf(chatId, messageId)).toEqual([]);
    expect(await runOf(messageId)).toMatchObject({ heardStatus: 'unreported' });
  });

  it("does not let someone else's report touch a reply, or use up its audio", async () => {
    const { chatId, generationId, messageId, clips } = await speak();
    const stranger = await ChatApp.other();
    try {
      const response = await report(
        chatId,
        generationId,
        { generatedClips: clips.length, heardClips: 0, heardToEnd: false, reason: 'stopped' },
        stranger,
      );
      expect(response.status).toBe(404);
    } finally {
      await stranger.close();
    }

    expect(await runOf(messageId)).toMatchObject({ heardStatus: 'pending' });
    expect(heldSpokenAudioCount()).toBe(1);
  });

  it('answers not found for a reply that does not exist', async () => {
    const { chat } = await app.seedChat();
    const response = await report(chat.id, randomUUID(), {
      generatedClips: 1,
      heardClips: 1,
      heardToEnd: true,
      reason: 'finished',
    });
    expect(response.status).toBe(404);
  });

  it('rejects a report that makes no sense', async () => {
    const { chatId, generationId } = await speak();
    const response = await report(chatId, generationId, {
      generatedClips: -1,
      heardClips: 0,
      heardToEnd: false,
      reason: 'because',
    });
    expect(response.status).toBe(400);
  });

  it('leaves a text-only reply alone', async () => {
    const { chat } = await app.seedChat();
    const result = await app.stream(`/${chat.id}/stream`, {
      message: `Tell me about sleep SCRIPT:SAY=${REPLY}`,
    });
    const committed = result.durable.find((event) => event.payload.type === 'generation.committed');
    if (committed?.payload.type !== 'generation.committed') throw new Error('Reply did not commit');
    expect(await runOf(committed.payload.message.id)).toBeNull();
    expect(heldSpokenAudioCount()).toBe(0);
  });
});
