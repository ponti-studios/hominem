import type {
  OutboxAssetStore,
  OutboxClock,
  OutboxIds,
  OutboxRecord,
  OutboxStore,
} from '~/services/outbox/core/types';

function copyRecord(record: OutboxRecord): OutboxRecord {
  return { ...record, assets: [...record.assets] };
}

export function createMemoryOutboxStore(): OutboxStore & {
  records(): OutboxRecord[];
} {
  let records: OutboxRecord[] = [];

  return {
    getByKey: (accountId, idempotencyKey) => {
      const record = records.find(
        (candidate) =>
          candidate.accountId === accountId && candidate.idempotencyKey === idempotencyKey,
      );
      return record ? copyRecord(record) : null;
    },
    get: (id) => {
      const record = records.find((candidate) => candidate.id === id);
      return record ? copyRecord(record) : null;
    },
    listAccount: (accountId) =>
      records.filter((record) => record.accountId === accountId).map(copyRecord),
    listAll: () => records.map(copyRecord),
    insert: (record) => {
      if (
        records.some(
          (candidate) =>
            candidate.accountId === record.accountId &&
            candidate.idempotencyKey === record.idempotencyKey,
        )
      ) {
        throw new Error('duplicate idempotency key');
      }
      records = [...records, copyRecord(record)];
    },
    update: (record) => {
      records = records.map((candidate) =>
        candidate.id === record.id ? copyRecord({ ...candidate, ...record }) : candidate,
      );
    },
    delete: (id) => {
      records = records.filter((record) => record.id !== id);
    },
    deleteAssets: (operationId) => {
      records = records.map((record) =>
        record.id === operationId ? { ...record, assets: [] } : record,
      );
    },
    clearAccount: (accountId) => {
      records = records.filter((record) => record.accountId !== accountId);
    },
    records: () => records.map(copyRecord),
  };
}

export function createMemoryOutboxAssets(): OutboxAssetStore & {
  staged: { accountId: string; operationId: string; ref: string; name: string }[];
  resolved: string[];
  removed: string[];
} {
  const staged: { accountId: string; operationId: string; ref: string; name: string }[] = [];
  const resolved: string[] = [];
  const removed: string[] = [];
  let counter = 0;

  return {
    staged,
    resolved,
    removed,
    async stage(accountId, operationId, asset) {
      counter += 1;
      const ref = `outbox/${accountId}/${operationId}/${counter}-${asset.name}`;
      staged.push({ accountId, operationId, ref, name: asset.name });
      return { ref, name: asset.name };
    },
    async resolve(_accountId, ref) {
      resolved.push(ref);
      return `file:///${ref}`;
    },
    async remove(_accountId, ref) {
      removed.push(ref);
    },
  };
}

export function createFakeClock(initial = 1_000): OutboxClock & {
  advance(ms: number): void;
} {
  let now = initial;
  return {
    now: () => now,
    advance: (ms) => {
      now += ms;
    },
  };
}

export function createFakeIds(prefix = 'op'): OutboxIds {
  let count = 0;
  return {
    newId: () => {
      count += 1;
      return `${prefix}-${count}`;
    },
  };
}
