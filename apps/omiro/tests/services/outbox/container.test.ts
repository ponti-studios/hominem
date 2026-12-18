import { describe, expect, it, vi } from 'vitest';

import { createOutboxContainer } from '~/services/outbox/core/container';
import type {
  OutboxAttemptContext,
  OutboxOutcome,
  OutboxPlugin,
  OutboxRecord,
} from '~/services/outbox/core/types';

import {
  createFakeClock,
  createFakeIds,
  createMemoryOutboxAssets,
  createMemoryOutboxStore,
} from '../../mocks/outbox';

interface TestPayload {
  message: string;
  stage?: string;
}

function validPayload(raw: unknown): TestPayload {
  if (typeof raw !== 'object' || raw === null) {
    throw new Error('Invalid payload');
  }
  const message = Reflect.get(raw, 'message');
  if (typeof message !== 'string') {
    throw new Error('Invalid payload');
  }
  const stage = Reflect.get(raw, 'stage');
  return typeof stage === 'string' ? { message, stage } : { message };
}

function testPlugin(override: Partial<OutboxPlugin<TestPayload>> = {}): OutboxPlugin<TestPayload> {
  return {
    kind: 'test-turn',
    payloadVersion: 1,
    validate: validPayload,
    execute: async () => ({ status: 'delivered', result: { accepted: true } }),
    ...override,
  };
}

function setup(
  overrides: {
    execute?: OutboxPlugin<TestPayload>['execute'];
    reconcile?: OutboxPlugin<TestPayload>['reconcile'];
    onDelivered?: OutboxPlugin<TestPayload>['onDelivered'];
    onDiscard?: OutboxPlugin<TestPayload>['onDiscard'];
    maxAttempts?: number;
    retryBaseMs?: number;
    retryMaxMs?: number;
    runtimeId?: string;
  } = {},
) {
  const store = createMemoryOutboxStore();
  const assets = createMemoryOutboxAssets();
  const clock = createFakeClock();
  const ids = createFakeIds();
  const plugin = testPlugin({
    ...(overrides.execute ? { execute: overrides.execute } : {}),
    ...(overrides.reconcile ? { reconcile: overrides.reconcile } : {}),
    ...(overrides.onDelivered ? { onDelivered: overrides.onDelivered } : {}),
    ...(overrides.onDiscard ? { onDiscard: overrides.onDiscard } : {}),
  });
  const container = createOutboxContainer({
    store,
    assets,
    clock,
    ids,
    ...(overrides.runtimeId ? { runtimeId: overrides.runtimeId } : {}),
    ...(overrides.maxAttempts !== undefined ? { maxAttempts: overrides.maxAttempts } : {}),
    retryBaseMs: overrides.retryBaseMs ?? 1_000,
    retryMaxMs: overrides.retryMaxMs ?? 30_000,
  });
  container.register(plugin);
  return { store, assets, clock, ids, container, plugin };
}

function enqueueInput(idempotencyKey = 'turn-1') {
  return {
    accountId: 'account-1',
    kind: 'test-turn',
    idempotencyKey,
    orderingKey: 'chat:chat-1',
    payload: { message: 'hello' },
  };
}

describe('createOutboxContainer', () => {
  it('stages assets, persists queued work, delivers it, and cleans assets', async () => {
    const onDelivered = vi.fn(async () => undefined);
    const executed: OutboxRecord<TestPayload>[] = [];
    const { container, store, assets, clock } = setup({
      execute: async (_ctx: OutboxAttemptContext<TestPayload>, operation) => {
        executed.push(operation);
        return { status: 'delivered', result: { chatId: 'chat-9' } };
      },
      onDelivered,
    });

    const queued = await container.enqueue({
      ...enqueueInput(),
      assets: [{ storage: 'outbox', sourceUri: 'file:///tmp/voice.m4a', name: 'voice.m4a' }],
    });
    expect(queued.state).toBe('queued');
    expect(assets.staged).toHaveLength(1);

    await container.resume();

    const delivered = store.getByKey('account-1', 'turn-1');
    expect(delivered).toMatchObject({
      state: 'delivered',
      result: { chatId: 'chat-9' },
      leaseOwner: null,
      attempts: 1,
      deliveredAt: clock.now(),
      assets: [],
    });
    expect(executed).toHaveLength(1);
    expect(executed[0]?.idempotencyKey).toBe('turn-1');
    expect(onDelivered).toHaveBeenCalledWith(
      expect.objectContaining({ idempotencyKey: 'turn-1' }),
      { chatId: 'chat-9' },
    );
    expect(assets.removed).toEqual([assets.staged[0]?.ref]);
  });

  it('deduplicates by account and idempotency key without executing twice', async () => {
    const execute = vi.fn(async (): Promise<OutboxOutcome> => ({ status: 'delivered' }));
    const { container, store } = setup({ execute });

    const first = await container.enqueue({ ...enqueueInput(), payload: { message: 'first' } });
    await container.resume();
    const second = await container.enqueue({ ...enqueueInput(), payload: { message: 'second' } });

    expect(second.id).toBe(first.id);
    expect(second.payload).toEqual({ message: 'first' });
    expect(execute).toHaveBeenCalledTimes(1);
    expect(store.listAccount('account-1')).toHaveLength(1);
  });

  it('rejects invalid payloads without staging assets or writing a row', async () => {
    const { container, store, assets } = setup();

    await expect(
      container.enqueue({
        ...enqueueInput(),
        payload: { message: 42 },
        assets: [{ storage: 'outbox', sourceUri: 'file:///tmp/voice.m4a', name: 'voice.m4a' }],
      }),
    ).rejects.toThrow('Invalid payload');

    expect(store.listAll()).toEqual([]);
    expect(assets.staged).toEqual([]);
  });

  it('cleans up already-staged assets when another asset fails', async () => {
    const { container, store, assets } = setup();
    const originalStage = assets.stage;
    let calls = 0;
    assets.stage = async (accountId, operationId, asset) => {
      calls += 1;
      if (calls === 2) {
        throw new Error('disk full');
      }
      return originalStage(accountId, operationId, asset);
    };

    await expect(
      container.enqueue({
        ...enqueueInput(),
        assets: [
          { storage: 'outbox', sourceUri: 'file:///tmp/one.m4a', name: 'one.m4a' },
          { storage: 'outbox', sourceUri: 'file:///tmp/two.m4a', name: 'two.m4a' },
        ],
      }),
    ).rejects.toThrow('disk full');
    expect(store.listAll()).toEqual([]);
    expect(assets.removed).toHaveLength(1);
  });

  it('serializes lanes and does not start the next turn before the first finishes', async () => {
    let releaseFirst = () => {};
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const calls: string[] = [];
    const { container } = setup({
      execute: async (_ctx, operation) => {
        calls.push(operation.idempotencyKey);
        if (operation.idempotencyKey === 'turn-1') {
          await firstGate;
        }
        return { status: 'delivered' };
      },
    });

    await container.enqueue({ ...enqueueInput('turn-1'), payload: { message: 'one' } });
    await container.enqueue({ ...enqueueInput('turn-2'), payload: { message: 'two' } });

    expect(calls).toEqual(['turn-1']);
    releaseFirst();
    await container.resume();
    expect(calls).toEqual(['turn-1', 'turn-2']);
  });

  it('keeps later operations in one lane blocked behind a retrying operation', async () => {
    const calls: string[] = [];
    const { container, store, clock } = setup({
      execute: async (_ctx, operation) => {
        calls.push(operation.idempotencyKey);
        if (operation.idempotencyKey === 'turn-1') {
          return { status: 'retry', error: 'offline', retryAfterMs: 60_000 };
        }
        return { status: 'delivered' };
      },
    });

    await container.enqueue({ ...enqueueInput('turn-1'), payload: { message: 'one' } });
    await container.resume();
    expect(store.getByKey('account-1', 'turn-1')).toMatchObject({
      state: 'waiting_retry',
      nextAttemptAt: clock.now() + 60_000,
    });

    await container.enqueue({ ...enqueueInput('turn-2'), payload: { message: 'two' } });
    await container.resume();
    expect(calls).toEqual(['turn-1']);
    expect(store.getByKey('account-1', 'turn-2')?.state).toBe('queued');
    container.dispose();
  });

  it('lets work in another lane run while one lane is waiting to retry', async () => {
    const calls: string[] = [];
    const { container } = setup({
      execute: async (_ctx, operation) => {
        calls.push(`${operation.orderingKey}:${operation.idempotencyKey}`);
        if (operation.idempotencyKey === 'turn-1') {
          return { status: 'retry', error: 'offline', retryAfterMs: 60_000 };
        }
        return { status: 'delivered' };
      },
    });

    await container.enqueue({ ...enqueueInput('turn-1'), payload: { message: 'one' } });
    await container.enqueue({
      ...enqueueInput('turn-2'),
      orderingKey: 'chat:chat-2',
      payload: { message: 'two' },
    });
    await container.resume();

    expect(calls).toEqual(['chat:chat-1:turn-1', 'chat:chat-2:turn-2']);
    container.dispose();
  });

  it('backs off retries, caps attempts, and lets manual retry start fresh', async () => {
    let shouldFail = true;
    const { container, store } = setup({
      maxAttempts: 2,
      retryBaseMs: 0,
      execute: async () => {
        if (shouldFail) {
          return { status: 'retry', error: 'offline' };
        }
        return { status: 'delivered' };
      },
    });

    const queued = await container.enqueue(enqueueInput());
    await container.resume();
    expect(store.get(queued.id)).toMatchObject({
      state: 'needs_attention',
      attempts: 2,
      lastError: 'offline',
      nextAttemptAt: null,
    });

    shouldFail = false;
    await container.retry(queued.id);
    await container.resume();
    expect(store.get(queued.id)).toMatchObject({
      state: 'delivered',
      attempts: 1,
    });
  });

  it('moves an ambiguous result to reconcile and delivers after confirmation', async () => {
    const execute = vi.fn(async (): Promise<OutboxOutcome> => ({
      status: 'needs_reconcile',
      error: 'connection dropped',
    }));
    const reconcile = vi.fn(async (): Promise<OutboxOutcome> => ({
      status: 'delivered',
      result: { chatId: 'chat-1' },
    }));
    const { container, store } = setup({
      retryBaseMs: 0,
      execute,
      reconcile,
    });

    const queued = await container.enqueue(enqueueInput());
    await container.resume();

    expect(execute).toHaveBeenCalledTimes(1);
    expect(reconcile).toHaveBeenCalledTimes(1);
    expect(store.get(queued.id)).toMatchObject({
      state: 'delivered',
      result: { chatId: 'chat-1' },
    });
  });

  it('recovers an interrupted in-flight operation through reconcile on the next runtime', async () => {
    const store = createMemoryOutboxStore();
    const assets = createMemoryOutboxAssets();
    const clock = createFakeClock();
    const never = new Promise<OutboxOutcome>(() => {});
    const first = createOutboxContainer({
      store,
      assets,
      clock,
      ids: createFakeIds('first'),
      runtimeId: 'runtime-1',
    });
    first.register(testPlugin({ execute: async () => never }));
    const queued = await first.enqueue({
      ...enqueueInput(),
      assets: [{ storage: 'outbox', sourceUri: 'file:///tmp/voice.m4a', name: 'voice.m4a' }],
    });
    await Promise.resolve();
    expect(store.get(queued.id)?.state).toBe('in_flight');
    first.dispose();

    const onDelivered = vi.fn(async () => undefined);
    const reconcile = vi.fn(async (): Promise<OutboxOutcome> => ({
      status: 'delivered',
      result: { chatId: 'chat-1' },
    }));
    const second = createOutboxContainer({
      store,
      assets,
      clock,
      ids: createFakeIds('second'),
      runtimeId: 'runtime-2',
    });
    second.register(testPlugin({ reconcile, onDelivered }));

    await second.resume();

    expect(reconcile).toHaveBeenCalledTimes(1);
    expect(store.get(queued.id)).toMatchObject({
      state: 'delivered',
      result: { chatId: 'chat-1' },
      leaseOwner: null,
    });
    expect(onDelivered).toHaveBeenCalledTimes(1);
    expect(assets.removed).toEqual([assets.staged[0]?.ref]);
  });

  it('persists checkpoints made while executing and exposes them to later attempts', async () => {
    let attempts = 0;
    const observed: TestPayload[] = [];
    const { container, store } = setup({
      retryBaseMs: 0,
      execute: async (ctx, operation) => {
        attempts += 1;
        if (attempts === 1) {
          await ctx.checkpoint({ stage: 'transcribed' });
          return { status: 'retry', error: 'try again' };
        }
        observed.push(operation.payload);
        return { status: 'delivered' };
      },
    });

    const queued = await container.enqueue(enqueueInput());
    await container.resume();

    expect(store.get(queued.id)?.payload).toEqual({
      message: 'hello',
      stage: 'transcribed',
    });
    expect(observed).toEqual([{ message: 'hello', stage: 'transcribed' }]);
  });

  it('discards an in-flight operation, aborts it, releases assets, and deletes the row', async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const onDiscard = vi.fn(async () => undefined);
    const { container, store, assets } = setup({
      onDiscard,
      execute: async (ctx) => {
        await new Promise<void>((resolve) => {
          ctx.signal.addEventListener('abort', () => resolve(), { once: true });
        });
        await gate;
        return { status: 'retry', error: 'aborted' };
      },
    });

    const queued = await container.enqueue({
      ...enqueueInput(),
      assets: [{ storage: 'outbox', sourceUri: 'file:///tmp/voice.m4a', name: 'voice.m4a' }],
    });
    await Promise.resolve();
    const discardPromise = container.discard(queued.id);
    release();
    await discardPromise;

    expect(onDiscard).toHaveBeenCalledWith(expect.objectContaining({ id: queued.id }));
    expect(assets.removed).toEqual([assets.staged[0]?.ref]);
    expect(store.get(queued.id)).toBeNull();
  });

  it('retries cleanup after a delivered operation whose cleanup failed', async () => {
    let firstCleanup = true;
    const onDelivered = vi.fn(async () => {
      if (firstCleanup) {
        firstCleanup = false;
        throw new Error('ack failed');
      }
    });
    const reconcile = vi.fn(async (): Promise<OutboxOutcome> => ({
      status: 'delivered',
      result: { chatId: 'chat-1' },
    }));
    const { container, store } = setup({
      retryBaseMs: 0,
      execute: async () => ({ status: 'delivered', result: { chatId: 'chat-1' } }),
      reconcile,
      onDelivered,
    });

    const queued = await container.enqueue(enqueueInput());
    await container.resume();

    expect(onDelivered).toHaveBeenCalledTimes(2);
    expect(reconcile).toHaveBeenCalledTimes(1);
    expect(store.get(queued.id)?.state).toBe('delivered');
  });

  it('clears one account without touching another and releases external and managed assets', async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const onDiscard = vi.fn(async () => undefined);
    const { container, store, assets } = setup({
      onDiscard,
      execute: async (_ctx, operation) => {
        if (operation.accountId === 'account-1') {
          await gate;
          return { status: 'retry', error: 'interrupted' };
        }
        return { status: 'delivered' };
      },
    });

    const first = await container.enqueue({
      ...enqueueInput('turn-1'),
      assets: [
        { storage: 'outbox', sourceUri: 'file:///tmp/voice.m4a', name: 'voice.m4a' },
        { storage: 'external', ref: 'watch-clip:1', name: 'watch clip' },
      ],
    });
    await container.enqueue({
      accountId: 'account-2',
      kind: 'test-turn',
      idempotencyKey: 'turn-2',
      orderingKey: 'chat:chat-2',
      payload: { message: 'other' },
    });
    await Promise.resolve();
    const clearing = container.clearAccount('account-1');
    release();
    await clearing;
    await container.resume();

    expect(onDiscard).toHaveBeenCalledWith(expect.objectContaining({ id: first.id }));
    expect(store.listAccount('account-1')).toEqual([]);
    expect(store.getByKey('account-2', 'turn-2')?.state).toBe('delivered');
    expect(assets.removed).toEqual([assets.staged[0]?.ref]);
  });

  it('notifies subscribers and returns stable snapshots until state changes', async () => {
    const listener = vi.fn();
    const { container } = setup({ execute: async () => ({ status: 'retry', error: 'later' }) });
    const unsubscribe = container.subscribe(listener);

    const queued = await container.enqueue(enqueueInput());
    const firstSnapshot = container.snapshot('account-1');
    expect(container.snapshot('account-1')).toBe(firstSnapshot);
    expect(firstSnapshot[0]?.id).toBe(queued.id);
    expect(listener).toHaveBeenCalled();

    await container.resume();
    expect(container.snapshot('account-1')[0]?.state).toBe('waiting_retry');
    unsubscribe();
    container.dispose();
  });
});
