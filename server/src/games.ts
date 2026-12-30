import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { ExplorerMove, Speed } from '../../shared/api.ts';

export interface GameMove {
  /** The position it was played in. */
  position: string;
  san: string;
}

export interface ImportedGame {
  /** The site's own ID, so that importing a game twice counts it once. */
  id: string;
  side: 'white' | 'black';
  speed: Speed;
  winner: 'white' | 'black' | 'none';
  moves: GameMove[];
}

/** Chess.com games by position. Kept apart from the cache, because they take long to import. */
export class GameStore {
  readonly #database: DatabaseSync;

  /** Pass `:memory:` for a temporary store. */
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.#database = new DatabaseSync(path);
    this.#database.exec(`
      CREATE TABLE IF NOT EXISTS games (
        id INTEGER PRIMARY KEY,
        player TEXT NOT NULL,
        site_id TEXT NOT NULL,
        side TEXT NOT NULL,
        speed TEXT NOT NULL,
        winner TEXT NOT NULL,
        UNIQUE (player, site_id)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS moves (
        position TEXT NOT NULL,
        game INTEGER NOT NULL REFERENCES games (id),
        san TEXT NOT NULL,
        PRIMARY KEY (position, game, san)
      ) STRICT, WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS finished_months (
        player TEXT NOT NULL,
        month TEXT NOT NULL,
        speed TEXT NOT NULL,
        PRIMARY KEY (player, month, speed)
      ) STRICT, WITHOUT ROWID;
    `);
  }

  has(player: string, id: string): boolean {
    return !!this.#database
      .prepare('SELECT 1 FROM games WHERE player = ? AND site_id = ?')
      .get(player.toLowerCase(), id);
  }

  /** Saves all the games or none. Those already here are left alone. */
  add(player: string, games: readonly ImportedGame[]) {
    const addGame = this.#database.prepare(
      'INSERT OR IGNORE INTO games (player, site_id, side, speed, winner) VALUES (?, ?, ?, ?, ?)',
    );
    // A game that repeats a position still counts once.
    const addMove = this.#database.prepare('INSERT OR IGNORE INTO moves VALUES (?, ?, ?)');
    this.#transaction(() => {
      for (const { id, side, speed, winner, moves } of games) {
        const added = addGame.run(player.toLowerCase(), id, side, speed, winner);
        if (!added.changes) continue;
        for (const { position, san } of moves) addMove.run(position, added.lastInsertRowid, san);
      }
    });
  }

  count(player: string): number {
    const row = this.#database
      .prepare('SELECT COUNT(*) AS games FROM games WHERE player = ?')
      .get(player.toLowerCase());
    return Number(row!.games);
  }

  movesFrom(
    position: string,
    player: string,
    side: 'white' | 'black',
    speeds: readonly Speed[],
  ): ExplorerMove[] {
    return this.#database
      .prepare(
        `SELECT san, SUM(winner = 'white') AS white, SUM(winner = 'none') AS draws, SUM(winner = 'black') AS black
         FROM moves JOIN games ON games.id = moves.game
         WHERE position = ? AND player = ? AND side = ? AND speed IN (${speeds.map(() => '?').join()})
         GROUP BY san`,
      )
      .all(position, player.toLowerCase(), side, ...speeds)
      .map((row) => ({
        san: String(row.san),
        white: Number(row.white),
        draws: Number(row.draws),
        black: Number(row.black),
      }));
  }

  /** Whether every game of the month at these speeds is here, so it need not be downloaded again. */
  isFinished(player: string, month: string, speeds: readonly Speed[]): boolean {
    const find = this.#database.prepare(
      'SELECT 1 FROM finished_months WHERE player = ? AND month = ? AND speed = ?',
    );
    return speeds.every((speed) => find.get(player.toLowerCase(), month, speed));
  }

  markFinished(player: string, month: string, speeds: readonly Speed[]) {
    const mark = this.#database.prepare('INSERT OR IGNORE INTO finished_months VALUES (?, ?, ?)');
    for (const speed of speeds) mark.run(player.toLowerCase(), month, speed);
  }

  close() {
    this.#database.close();
  }

  #transaction(work: () => void) {
    this.#database.exec('BEGIN');
    try {
      work();
      this.#database.exec('COMMIT');
    } catch (error) {
      this.#database.exec('ROLLBACK');
      throw error;
    }
  }
}
