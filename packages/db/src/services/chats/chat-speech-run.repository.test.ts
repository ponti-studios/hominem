import { randomUUID } from 'node:crypto';

import { afterEach, describe, expect, it } from 'vitest';

import { authDb, db } from '../../db';
import { ChatSpeechRunRepository } from './chat-speech-run.repository';

describe('ChatSpeechRunRepository', () => {
  const userIds: string[] = [];

  afterEach(async () => {
    for (const userId of userIds.splice(0)) {
      await authDb.deleteFrom('user').where('id', '=', userId).execute();
    }
  });

  async function createFixture() {
    const userId = randomUUID();
    const chatId = randomUUID();
    const messageId = randomUUID();
    userIds.push(userId);

    await authDb
      .insertInto('user')
      .values({ id: userId, name: 'Speech Test User', email: `${userId}@example.com` })
      .execute();
    await db
      .insertInto('app.chats')
      .values({ id: chatId, ownerUserid: userId, title: 'Speech test' })
      .execute();
    await db
      .insertInto('app.chatMessages')
      .values({
        id: messageId,
        chatId,
        authorUserid: userId,
        role: 'assistant',
        content: 'Hello from speech',
      })
      .execute();

    return { userId, chatId, messageId };
  }

  it('stores multiple runs for one message and reconciles their state', async () => {
    const baseline = await ChatSpeechRunRepository.getUsageHealth(db);
    const fixture = await createFixture();
    const first = await ChatSpeechRunRepository.create(db, {
      id: randomUUID(),
      messageId: fixture.messageId,
      ownerUserId: fixture.userId,
      usageEventId: randomUUID(),
      provider: 'openrouter',
      characterCount: 18,
    });
    const second = await ChatSpeechRunRepository.create(db, {
      id: randomUUID(),
      messageId: fixture.messageId,
      ownerUserId: fixture.userId,
      usageEventId: randomUUID(),
      provider: 'openrouter',
      characterCount: 18,
    });

    expect(first.id).not.toBe(second.id);
    // Unique per run: a fixed id collides with rows left behind by an interrupted run.
    const providerGenerationId = `gen-tts-${randomUUID()}`;
    await ChatSpeechRunRepository.setProviderGenerationId(db, {
      id: first.id,
      providerGenerationId,
    });
    await ChatSpeechRunRepository.markComplete(db, { id: first.id, status: 'succeeded' });
    await ChatSpeechRunRepository.markReconciliation(db, { id: first.id, status: 'succeeded' });

    await expect(
      ChatSpeechRunRepository.setProviderGenerationId(db, {
        id: second.id,
        providerGenerationId,
      }),
    ).rejects.toThrow();

    // Scope to this fixture: the shared test DB can hold other runs.
    const pending = await ChatSpeechRunRepository.listPending(db);
    expect(pending.filter((run) => run.ownerUserId === fixture.userId)).toEqual([]);
    await expect(ChatSpeechRunRepository.getUsageHealth(db)).resolves.toMatchObject({
      pendingCount: baseline.pendingCount + 1,
      missingUsageEventCount: baseline.missingUsageEventCount + 1,
      succeededCount: baseline.succeededCount + 1,
    });
    expect(await ChatSpeechRunRepository.getById(db, first.id, fixture.userId)).toMatchObject({
      providerGenerationId,
      status: 'succeeded',
      reconciliationStatus: 'succeeded',
    });
  });

  it('recovers speech persistence idempotently without counting the first reconciliation as a retry', async () => {
    const fixture = await createFixture();
    const input = {
      id: randomUUID(),
      messageId: fixture.messageId,
      ownerUserId: fixture.userId,
      usageEventId: randomUUID(),
      provider: 'openrouter',
      characterCount: 18,
    };

    const created = await ChatSpeechRunRepository.createIfAbsent(db, input);
    const recovered = await ChatSpeechRunRepository.createIfAbsent(db, input);
    await ChatSpeechRunRepository.markInitialReconciliation(db, {
      id: recovered.id,
      status: 'succeeded',
    });

    expect(recovered.id).toBe(created.id);
    expect(await ChatSpeechRunRepository.getById(db, created.id)).toMatchObject({
      reconciliationStatus: 'succeeded',
      reconciliationAttempts: 0,
    });
    await expect(
      ChatSpeechRunRepository.createIfAbsent(db, { ...input, characterCount: 19 }),
    ).rejects.toThrow('Chat speech run idempotency key was reused with different input');
  });

  it('enforces owner filtering and message deletion cascade', async () => {
    const fixture = await createFixture();
    const otherUserId = randomUUID();
    userIds.push(otherUserId);
    await authDb
      .insertInto('user')
      .values({ id: otherUserId, name: 'Other User', email: `${otherUserId}@example.com` })
      .execute();

    const run = await ChatSpeechRunRepository.create(db, {
      id: randomUUID(),
      messageId: fixture.messageId,
      ownerUserId: fixture.userId,
      usageEventId: randomUUID(),
      provider: 'openrouter',
      characterCount: 18,
    });

    expect(await ChatSpeechRunRepository.getById(db, run.id, otherUserId)).toBeNull();

    await db.deleteFrom('app.chatMessages').where('id', '=', fixture.messageId).execute();
    expect(await ChatSpeechRunRepository.getById(db, run.id)).toBeNull();
  });

  describe('what was heard', () => {
    async function livePendingRun() {
      const fixture = await createFixture();
      const run = await ChatSpeechRunRepository.create(db, {
        id: randomUUID(),
        messageId: fixture.messageId,
        ownerUserId: fixture.userId,
        usageEventId: randomUUID(),
        provider: 'openrouter',
        characterCount: 120,
        heard: { heardStatus: 'pending', generatedClipCount: 4 },
      });
      return { fixture, run };
    }

    it('is not tracked for on-demand speech and runs made before it was recorded', async () => {
      const fixture = await createFixture();
      const run = await ChatSpeechRunRepository.create(db, {
        id: randomUUID(),
        messageId: fixture.messageId,
        ownerUserId: fixture.userId,
        usageEventId: randomUUID(),
        provider: 'openrouter',
        characterCount: 10,
      });

      expect(run).toMatchObject({
        heardStatus: 'not_tracked',
        generatedClipCount: null,
        heardClipCount: null,
        unheardReason: null,
        audioStored: false,
      });
    });

    it('starts a live run as pending, with how many clips were generated', async () => {
      const { run } = await livePendingRun();
      expect(run).toMatchObject({
        heardStatus: 'pending',
        generatedClipCount: 4,
        heardClipCount: null,
        audioStored: false,
      });
    });

    it('records what the phone reported, once', async () => {
      const { run } = await livePendingRun();

      const recorded = await ChatSpeechRunRepository.recordHeard(db, {
        id: run.id,
        heardStatus: 'partial',
        generatedClipCount: 4,
        heardClipCount: 2,
        unheardReason: 'stopped',
      });
      expect(recorded).toMatchObject({
        heardStatus: 'partial',
        heardClipCount: 2,
        unheardReason: 'stopped',
        audioStored: false,
      });

      // A second report, or a late sweep, does not rewrite what was recorded.
      const again = await ChatSpeechRunRepository.recordHeard(db, {
        id: run.id,
        heardStatus: 'heard',
        generatedClipCount: 4,
        heardClipCount: 4,
        audioStored: true,
      });
      expect(again).toBeNull();
      expect(await ChatSpeechRunRepository.getById(db, run.id)).toMatchObject({
        heardStatus: 'partial',
        heardClipCount: 2,
      });
    });

    it('keeps the audio only for a reply that was heard to the end', async () => {
      const { run } = await livePendingRun();
      const recorded = await ChatSpeechRunRepository.recordHeard(db, {
        id: run.id,
        heardStatus: 'heard',
        generatedClipCount: 4,
        heardClipCount: 4,
        audioStored: true,
      });
      expect(recorded).toMatchObject({ heardStatus: 'heard', audioStored: true });
    });

    it('finds the newest run for a message, for its owner only', async () => {
      const { fixture, run } = await livePendingRun();
      const newer = await ChatSpeechRunRepository.create(db, {
        id: randomUUID(),
        messageId: fixture.messageId,
        ownerUserId: fixture.userId,
        usageEventId: randomUUID(),
        provider: 'openrouter',
        characterCount: 5,
      });

      const found = await ChatSpeechRunRepository.getLatestByMessageId(
        db,
        fixture.messageId,
        fixture.userId,
      );
      expect(found?.id).toBe(newer.id);
      expect(found?.id).not.toBe(run.id);
      expect(
        await ChatSpeechRunRepository.getLatestByMessageId(db, fixture.messageId, randomUUID()),
      ).toBeNull();
    });

    it('rejects a heard status it does not know', async () => {
      const fixture = await createFixture();
      await expect(
        db
          .insertInto('app.chatSpeechRuns')
          .values({
            messageId: fixture.messageId,
            ownerUserId: fixture.userId,
            usageEventId: randomUUID(),
            provider: 'openrouter',
            characterCount: 1,
            heardStatus: 'maybe',
          })
          .execute(),
      ).rejects.toThrow();
    });
  });
});
