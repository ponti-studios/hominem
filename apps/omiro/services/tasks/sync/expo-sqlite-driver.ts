import { openDatabaseSync } from 'expo-sqlite';

import type { SqlRow, SqliteDriver } from './sqlite-task-store';

export function openTasksDatabase(): SqliteDriver {
  const db = openDatabaseSync('omiro-tasks.db');
  db.execSync('PRAGMA journal_mode = WAL;');

  return {
    exec: (sql) => db.execSync(sql),
    run: (sql, params = []) => ({ lastInsertRowId: db.runSync(sql, params).lastInsertRowId }),
    all: (sql, params = []) => db.getAllSync<SqlRow>(sql, params),
  };
}
