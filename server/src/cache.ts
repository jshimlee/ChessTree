import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export interface Cached<T> {
  value: T;
  savedAt: number;
}

/** Stores JSON results by kind and position. */
export class Cache {
  readonly #database: DatabaseSync;

  /** Pass `:memory:` for a temporary cache. */
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.#database = new DatabaseSync(path);
    this.#database.exec(`
      CREATE TABLE IF NOT EXISTS results (
        kind TEXT NOT NULL,
        position TEXT NOT NULL,
        value TEXT NOT NULL,
        saved_at INTEGER NOT NULL,
        PRIMARY KEY (kind, position)
      ) STRICT
    `);
  }

  get<T>(kind: string, position: string): Cached<T> | undefined {
    const row = this.#database
      .prepare('SELECT value, saved_at FROM results WHERE kind = ? AND position = ?')
      .get(kind, position);
    return row && { value: JSON.parse(String(row.value)) as T, savedAt: Number(row.saved_at) };
  }

  set(kind: string, position: string, value: unknown) {
    this.#database
      .prepare('INSERT OR REPLACE INTO results VALUES (?, ?, ?, ?)')
      .run(kind, position, JSON.stringify(value), Date.now());
  }

  close() {
    this.#database.close();
  }
}
