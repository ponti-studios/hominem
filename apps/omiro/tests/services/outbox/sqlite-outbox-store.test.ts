import { DatabaseSync } from 'node:sqlite';

import { describe, expect, it } from 'vitest';

import type { OutboxRecord } from '~/services/outbox/core/types';
import {
  createSqliteOutboxStore,
  type OutboxSqlValue,
  type OutboxSqliteDriver,
} from '~/services/outbox/expo/sqlite-outbox-store';

function nodeDriver(): OutboxSqliteDriver {
  const db = new DatabaseSync(':memory:');
  return {
    exec: (sql) => db.exec(sql),
    run: (sql, params: OutboxSqlValue[] = []) => {
      db.prepare(sql).run(...params);
    },
    all: (sql, params: OutboxSqlValue[] = []) => db.prepare(sql).all(...params),
  };
}

function record(overrides: Partial<OutboxRecord> = {}): OutboxRecord {
  return {
    id: 'op-1',
    accountId: 'account-1',
    kind: 'phone-voice-turn',
    idempotencyKey: 'turn-1',
    orderingKey: 'chat:chat-1',
    payloadVersion: 1,
    payload: { message: 'hello' },
    state: 'queued',
    attempts: 0,
    nextAttemptAt: 1_000,
    leaseOwner: null,
    leaseExpiresAt: null,
    lastError: null,
    result: null,
    createdAt: 1_000,
    updatedAt: 1_000,
    deliveredAt: null,
    assets: [
      {
        id: 'asset-1',
        operationId: 'op-1',
        storage: 'outbox',
        ref: 'account-1/op-1/voice.m4a',
        name: 'voice.m4a',
        createdAt: 1_000,
      },
    ],
    ...overrides,
  };
}

describe('createSqliteOutboxStore', () => {
  it('round-trips operations with payload, result, and assets', () => {
    const store = createSqliteOutboxStore(nodeDriver());
    const item = record({
      state: 'in_flight',
      attempts: 2,
      leaseOwner: 'runtime-1',
      leaseExpiresAt: 2_000,
      lastError: 'retrying',
      result: { chatId: 'chat-1' },
      updatedAt: 1_500,
      deliveredAt: null,
    });

    store.insert(item);

    expect(store.get('op-1')).toEqual(item);
    expect(store.getByKey('account-1', 'turn-1')).toEqual(item);
    expect(store.listAccount('account-1')).toEqual([item]);
    expect(store.listAll()).toEqual([item]);
  });

  it('updates mutable fields without touching assets', () => {
    const store = createSqliteOutboxStore(nodeDriver());
    store.insert(record());

    store.update({
      ...record(),
      payload: { message: 'updated', stage: 'transcribed' },
      state: 'waiting_retry',
      attempts: 1,
      nextAttemptAt: 5_000,
      lastError: 'offline',
      result: { ok: false },
      updatedAt: 4_000,
      deliveredAt: 3_000,
    });

    expect(store.get('op-1')).toMatchObject({
      payload: { message: 'updated', stage: 'transcribed' },
      state: 'waiting_retry',
      attempts: 1,
      nextAttemptAt: 5_000,
      lastError: 'offline',
      result: { ok: false },
      updatedAt: 4_000,
      deliveredAt: 3_000,
      assets: [expect.objectContaining({ id: 'asset-1' })],
    });
  });

  it('enforces unique account and idempotency key pairs', () => {
    const store = createSqliteOutboxStore(nodeDriver());
    store.insert(record());

    expect(() => store.insert(record({ id: 'op-2' }))).toThrow();
    expect(() =>
      store.insert(
        record({ id: 'op-2', accountId: 'account-2', idempotencyKey: 'turn-1', assets: [] }),
      ),
    ).not.toThrow();
  });

  it('deletes operation assets with the operation and clears assets explicitly', () => {
    const store = createSqliteOutboxStore(nodeDriver());
    store.insert(record());

    store.deleteAssets('op-1');
    expect(store.get('op-1')?.assets).toEqual([]);
    expect(store.get('op-1')?.state).toBe('queued');

    store.insert(
      record({
        id: 'op-2',
        idempotencyKey: 'turn-2',
        assets: [
          {
            id: 'asset-2',
            operationId: 'op-2',
            storage: 'external',
            ref: 'watch-clip:2',
            name: 'watch-clip',
            createdAt: 1_000,
          },
        ],
      }),
    );
    store.delete('op-2');
    expect(store.get('op-2')).toBeNull();
    expect(store.listAll().map((item) => item.id)).toEqual(['op-1']);
  });

  it('clears all operations and assets for one account only', () => {
    const store = createSqliteOutboxStore(nodeDriver());
    store.insert(record());
    store.insert(
      record({
        id: 'op-2',
        accountId: 'account-2',
        idempotencyKey: 'turn-2',
        assets: [],
      }),
    );

    store.clearAccount('account-1');

    expect(store.listAccount('account-1')).toEqual([]);
    expect(store.getByKey('account-2', 'turn-2')).toMatchObject({ id: 'op-2' });
  });

  it('reopens an existing database without losing rows or rerunning migrations', () => {
    const driver = nodeDriver();
    const first = createSqliteOutboxStore(driver);
    first.insert(record());
    const second = createSqliteOutboxStore(driver);

    expect(second.getByKey('account-1', 'turn-1')).toMatchObject({
      id: 'op-1',
      payload: { message: 'hello' },
    });
  });

  it('keeps creation order for same-millisecond enqueues', () => {
    const store = createSqliteOutboxStore(nodeDriver());
    store.insert(record({ id: 'op-a', idempotencyKey: 'a', assets: [] }));
    store.insert(record({ id: 'op-b', idempotencyKey: 'b', assets: [] }));

    expect(store.listAll().map((item) => item.id)).toEqual(['op-a', 'op-b']);
  });
});
