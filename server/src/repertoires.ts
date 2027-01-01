import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { SavedMove, SavedRepertoire } from '../../shared/api.ts';
import { ServiceError } from './errors.ts';

/** The user's repertoires. Kept apart from the cache and games, because they cannot be downloaded again. */
export class RepertoireDatabase {
  readonly #database: DatabaseSync;

  /** Pass `:memory:` for a temporary store. */
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.#database = new DatabaseSync(path);
    this.#database.exec(`
      CREATE TABLE IF NOT EXISTS repertoires (
        number INTEGER PRIMARY KEY,
        id TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        side TEXT NOT NULL,
        exported INTEGER NOT NULL,
        moves TEXT NOT NULL
      ) STRICT;
    `);
  }

  /** Oldest first. */
  list(): SavedRepertoire[] {
    return this.#database
      .prepare('SELECT id, name, side, exported, moves FROM repertoires ORDER BY number')
      .all()
      .map((row) => ({
        id: String(row.id),
        name: String(row.name),
        side: row.side === 'white' ? 'white' : 'black',
        exported: row.exported === 1,
        moves: JSON.parse(String(row.moves)) as SavedMove[],
      }));
  }

  /** Adds the repertoire, or replaces the one with the same ID. */
  save(id: string, input: unknown) {
    const { name, side, exported, moves } = parseRepertoire(input);
    this.#database
      .prepare(
        `INSERT INTO repertoires (id, name, side, exported, moves) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET
           name = excluded.name, side = excluded.side,
           exported = excluded.exported, moves = excluded.moves`,
      )
      .run(id, name, side, Number(exported), JSON.stringify(moves));
  }

  remove(id: string) {
    this.#database.prepare('DELETE FROM repertoires WHERE id = ?').run(id);
  }

  close() {
    this.#database.close();
  }
}

/** Checks the shape only. The client is what knows the rules of a repertoire. */
function parseRepertoire(input: unknown): Omit<SavedRepertoire, 'id'> {
  const { name, side, exported, moves } = (input ?? {}) as Partial<
    Record<keyof SavedRepertoire, unknown>
  >;
  if (
    typeof name !== 'string' ||
    (side !== 'white' && side !== 'black') ||
    typeof exported !== 'boolean' ||
    !Array.isArray(moves)
  ) {
    throw invalid();
  }
  return { name, side, exported, moves: moves.map(parseMove) };
}

function parseMove(input: unknown): SavedMove {
  const { from, to, uci, san } = (input ?? {}) as Partial<Record<keyof SavedMove, unknown>>;
  if (
    typeof from !== 'string' ||
    typeof to !== 'string' ||
    typeof uci !== 'string' ||
    typeof san !== 'string'
  ) {
    throw invalid();
  }
  return { from, to, uci, san };
}

const invalid = () => new ServiceError('bad-repertoire', 'That is not a valid repertoire.');
