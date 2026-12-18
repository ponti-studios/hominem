import { openDatabaseSync } from 'expo-sqlite';

import type { OutboxSqlRow, OutboxSqliteDriver } from './sqlite-outbox-store';

export function openOutboxDatabase(): OutboxSqliteDriver {
  const db = openDatabaseSync('omiro-outbox.db');
  db.execSync('PRAGMA journal_mode = WAL;');

  return {
    exec: (sql) => db.execSync(sql),
    run: (sql, params = []) => {
      db.runSync(sql, params);
    },
    all: (sql, params = []) => db.getAllSync<OutboxSqlRow>(sql, params),
  };
}
