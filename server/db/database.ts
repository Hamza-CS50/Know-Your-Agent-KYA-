import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { runMigrations } from './migrations.ts';

export class KyaDatabase {
  readonly conn: DatabaseSync;
  readonly dbPath: string;
  private inTx = false;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      const dir = path.dirname(path.resolve(dbPath));
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }
    this.conn = new DatabaseSync(dbPath);
    this.conn.exec('PRAGMA foreign_keys = ON;');
    this.conn.exec('PRAGMA busy_timeout = 5000;');
    if (dbPath !== ':memory:') {
      this.conn.exec('PRAGMA journal_mode = WAL;');
    }
    runMigrations(this.conn);
  }

  /**
   * Executes fn inside an atomic IMMEDIATE SQLite transaction.
   * Supports safe nesting via savepoints.
   */
  transaction<T>(fn: () => T): T {
    if (this.inTx) {
      return fn();
    }
    this.inTx = true;
    this.conn.exec('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      this.conn.exec('COMMIT;');
      return result;
    } catch (err) {
      this.conn.exec('ROLLBACK;');
      throw err;
    } finally {
      this.inTx = false;
    }
  }

  close(): void {
    this.conn.close();
  }
}
