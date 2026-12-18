import type {
  OutboxAssetRef,
  OutboxAssetStorage,
  OutboxRecord,
  OutboxState,
  OutboxStore,
} from '../core/types';

export type OutboxSqlValue = string | number | null;
export type OutboxSqlRow = Record<string, unknown>;

export interface OutboxSqliteDriver {
  exec(sql: string): void;
  run(sql: string, params?: OutboxSqlValue[]): void;
  all(sql: string, params?: OutboxSqlValue[]): OutboxSqlRow[];
}

const SCHEMA_VERSION = 1;

function text(row: OutboxSqlRow, key: string): string {
  const value = row[key];
  return typeof value === 'string' ? value : '';
}

function nullableText(row: OutboxSqlRow, key: string): string | null {
  const value = row[key];
  return typeof value === 'string' ? value : null;
}

function numberValue(row: OutboxSqlRow, key: string): number {
  const value = row[key];
  return typeof value === 'number' ? value : 0;
}

function nullableNumber(row: OutboxSqlRow, key: string): number | null {
  const value = row[key];
  return typeof value === 'number' ? value : null;
}

function parseJson(raw: string | null): unknown {
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function toState(value: string): OutboxState {
  switch (value) {
    case 'queued':
    case 'in_flight':
    case 'waiting_retry':
    case 'needs_reconcile':
    case 'needs_attention':
    case 'delivered':
    case 'discarding':
      return value;
    default:
      throw new Error(`Unknown outbox state: ${value}`);
  }
}

function toStorage(value: string): OutboxAssetStorage {
  return value === 'external' ? 'external' : 'outbox';
}

function toAsset(row: OutboxSqlRow): OutboxAssetRef {
  return {
    id: text(row, 'id'),
    operationId: text(row, 'operation_id'),
    storage: toStorage(text(row, 'storage')),
    ref: text(row, 'ref'),
    name: text(row, 'name'),
    createdAt: numberValue(row, 'created_at'),
  };
}

function migrate(db: OutboxSqliteDriver) {
  const [versionRow] = db.all('PRAGMA user_version');
  const version = versionRow?.['user_version'];
  if (typeof version === 'number' && version >= SCHEMA_VERSION) {
    return;
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS outbox_operations (
      id TEXT PRIMARY KEY NOT NULL,
      account_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      idempotency_key TEXT NOT NULL,
      ordering_key TEXT NOT NULL,
      payload_version INTEGER NOT NULL,
      payload_json TEXT NOT NULL,
      result_json TEXT,
      state TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      next_attempt_at INTEGER,
      lease_owner TEXT,
      lease_expires_at INTEGER,
      last_error TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      delivered_at INTEGER,
      UNIQUE(account_id, idempotency_key)
    );
    CREATE INDEX IF NOT EXISTS outbox_operations_due_idx
      ON outbox_operations(state, next_attempt_at, created_at);
    CREATE INDEX IF NOT EXISTS outbox_operations_lane_idx
      ON outbox_operations(account_id, ordering_key, created_at);
    CREATE TABLE IF NOT EXISTS outbox_assets (
      id TEXT PRIMARY KEY NOT NULL,
      operation_id TEXT NOT NULL,
      storage TEXT NOT NULL,
      ref TEXT NOT NULL,
      name TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS outbox_assets_operation_idx ON outbox_assets(operation_id);
  `);
  db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
}

function transaction<T>(db: OutboxSqliteDriver, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function createSqliteOutboxStore(db: OutboxSqliteDriver): OutboxStore {
  migrate(db);

  const loadAssets = (operationId: string): OutboxAssetRef[] =>
    db
      .all('SELECT * FROM outbox_assets WHERE operation_id = ? ORDER BY rowid ASC', [operationId])
      .map(toAsset);

  const toRecord = (row: OutboxSqlRow, assets: OutboxAssetRef[]): OutboxRecord => ({
    id: text(row, 'id'),
    accountId: text(row, 'account_id'),
    kind: text(row, 'kind'),
    idempotencyKey: text(row, 'idempotency_key'),
    orderingKey: text(row, 'ordering_key'),
    payloadVersion: numberValue(row, 'payload_version'),
    payload: parseJson(text(row, 'payload_json')),
    state: toState(text(row, 'state')),
    attempts: numberValue(row, 'attempts'),
    nextAttemptAt: nullableNumber(row, 'next_attempt_at'),
    leaseOwner: nullableText(row, 'lease_owner'),
    leaseExpiresAt: nullableNumber(row, 'lease_expires_at'),
    lastError: nullableText(row, 'last_error'),
    result: parseJson(nullableText(row, 'result_json')),
    createdAt: numberValue(row, 'created_at'),
    updatedAt: numberValue(row, 'updated_at'),
    deliveredAt: nullableNumber(row, 'delivered_at'),
    assets,
  });

  const loadRow = (row: OutboxSqlRow): OutboxRecord => {
    const id = text(row, 'id');
    return toRecord(row, loadAssets(id));
  };

  const insertAssets = (operationId: string, assets: readonly OutboxAssetRef[]) => {
    for (const asset of assets) {
      db.run(
        'INSERT INTO outbox_assets (id, operation_id, storage, ref, name, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        [asset.id, operationId, asset.storage, asset.ref, asset.name, asset.createdAt],
      );
    }
  };

  return {
    getByKey: (accountId, idempotencyKey) => {
      const [row] = db.all(
        'SELECT * FROM outbox_operations WHERE account_id = ? AND idempotency_key = ?',
        [accountId, idempotencyKey],
      );
      return row ? loadRow(row) : null;
    },
    get: (id) => {
      const [row] = db.all('SELECT * FROM outbox_operations WHERE id = ?', [id]);
      return row ? loadRow(row) : null;
    },
    listAccount: (accountId) =>
      db
        .all('SELECT * FROM outbox_operations WHERE account_id = ? ORDER BY rowid ASC', [accountId])
        .map(loadRow),
    listAll: () => db.all('SELECT * FROM outbox_operations ORDER BY rowid ASC').map(loadRow),
    insert: (record) => {
      transaction(db, () => {
        db.run(
          `INSERT INTO outbox_operations
            (id, account_id, kind, idempotency_key, ordering_key, payload_version, payload_json,
             result_json, state, attempts, next_attempt_at, lease_owner, lease_expires_at,
             last_error, created_at, updated_at, delivered_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            record.id,
            record.accountId,
            record.kind,
            record.idempotencyKey,
            record.orderingKey,
            record.payloadVersion,
            JSON.stringify(record.payload),
            record.result === null ? null : JSON.stringify(record.result),
            record.state,
            record.attempts,
            record.nextAttemptAt,
            record.leaseOwner,
            record.leaseExpiresAt,
            record.lastError,
            record.createdAt,
            record.updatedAt,
            record.deliveredAt,
          ],
        );
        insertAssets(record.id, record.assets);
      });
    },
    update: (record) => {
      db.run(
        `UPDATE outbox_operations SET
          payload_version = ?, payload_json = ?, result_json = ?, state = ?, attempts = ?,
          next_attempt_at = ?, lease_owner = ?, lease_expires_at = ?, last_error = ?,
          updated_at = ?, delivered_at = ?
         WHERE id = ?`,
        [
          record.payloadVersion,
          JSON.stringify(record.payload),
          record.result === null ? null : JSON.stringify(record.result),
          record.state,
          record.attempts,
          record.nextAttemptAt,
          record.leaseOwner,
          record.leaseExpiresAt,
          record.lastError,
          record.updatedAt,
          record.deliveredAt,
          record.id,
        ],
      );
    },
    delete: (id) => {
      transaction(db, () => {
        db.run('DELETE FROM outbox_assets WHERE operation_id = ?', [id]);
        db.run('DELETE FROM outbox_operations WHERE id = ?', [id]);
      });
    },
    deleteAssets: (operationId) => {
      db.run('DELETE FROM outbox_assets WHERE operation_id = ?', [operationId]);
    },
    clearAccount: (accountId) => {
      transaction(db, () => {
        db.run(
          'DELETE FROM outbox_assets WHERE operation_id IN (SELECT id FROM outbox_operations WHERE account_id = ?)',
          [accountId],
        );
        db.run('DELETE FROM outbox_operations WHERE account_id = ?', [accountId]);
      });
    },
  };
}
