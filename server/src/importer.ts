import { setImmediate, setTimeout } from 'node:timers/promises';
import {
  type ChesscomSpeed,
  chesscomSpeeds,
  type ChesscomStatus,
  type ImportOptions,
  type ImportStatus,
  USERNAME,
} from '../../shared/api.ts';
import { type ChesscomClient, type ChesscomGame, openingMoves } from './chesscom.ts';
import { ServiceError } from './errors.ts';
import type { GameStore, ImportedGame } from './games.ts';

const RATE_LIMIT_PAUSE_MS = 60_000;
const MAX_PAUSES_IN_A_ROW = 5;

const username = new RegExp(`^${USERNAME}$`);

export interface Importer {
  /** Begins in the background. Only one import runs at a time. */
  start(options: unknown): ImportStatus;
  cancel(): void;
  status(player: unknown): ChesscomStatus;
}

export function createImporter(store: GameStore, chesscom: ChesscomClient): Importer {
  let current: { status: ImportStatus; controller: AbortController } | undefined;
  const isActive = () =>
    current?.status.state === 'running' || current?.status.state === 'waiting';

  async function run(
    { player, from, to, speeds }: ImportOptions,
    status: ImportStatus,
    signal: AbortSignal,
  ) {
    /** Waits out rate limits, which a long import can expect. */
    async function patiently<T>(request: () => Promise<T>): Promise<T> {
      for (let pauses = 0; ; pauses++) {
        try {
          return await request();
        } catch (error) {
          const isLimited = error instanceof ServiceError && error.code === 'rate-limited';
          if (!isLimited || pauses === MAX_PAUSES_IN_A_ROW) throw error;
          status.state = 'waiting';
          await setTimeout(RATE_LIMIT_PAUSE_MS, undefined, { signal });
          status.state = 'running';
        }
      }
    }

    const months = (await patiently(() => chesscom.months(player, signal)))
      .filter((month) => (!from || month >= from.slice(0, 7)) && (!to || month <= to.slice(0, 7)))
      // Newest first, because recent games matter most.
      .sort()
      .reverse();
    status.monthsTotal = months.length;

    for (const month of months) {
      if (!store.isFinished(player, month, speeds)) {
        const downloadedAt = Date.now();
        const games = await patiently(() => chesscom.games(player, month, signal));
        const wanted: ImportedGame[] = [];
        for (const game of games) {
          const speed = speeds.find((speed) => speed === game.time_class);
          const day = new Date(game.end_time * 1000).toISOString().slice(0, 10);
          if (!speed || (from && day < from) || (to && day > to)) continue;
          if (store.has(player, game.uuid)) continue;
          const imported = toImported(game, player, speed);
          if (imported) wanted.push(imported);
          // Replaying is slow, so let the server answer other requests in between.
          await setImmediate();
          signal.throwIfAborted();
        }
        signal.throwIfAborted();
        store.add(player, wanted);
        status.gamesAdded += wanted.length;
        if (isWholeMonth(month, from, to, downloadedAt)) store.markFinished(player, month, speeds);
      }
      status.monthsDone++;
    }
  }

  return {
    start(input) {
      const options = parseOptions(input);
      if (isActive()) {
        throw new ServiceError('import-running', 'Another import is still running.');
      }
      const controller = new AbortController();
      const status: ImportStatus = {
        player: options.player,
        state: 'running',
        monthsDone: 0,
        monthsTotal: 0,
        gamesAdded: 0,
      };
      current = { status, controller };
      run(options, status, controller.signal).then(
        () => {
          status.state = 'done';
        },
        (error: unknown) => {
          if (controller.signal.aborted) {
            status.state = 'cancelled';
            return;
          }
          status.state = 'failed';
          if (error instanceof ServiceError) {
            status.message = error.message;
          } else {
            console.error(error);
            status.message = 'Something went wrong on the server.';
          }
        },
      );
      return status;
    },

    cancel() {
      current?.controller.abort();
    },

    status(player) {
      return {
        games: typeof player === 'string' ? store.count(player) : 0,
        import: current?.status ?? null,
      };
    },
  };
}

function parseOptions(input: unknown): ImportOptions {
  const { player, from, to, speeds } = (input ?? {}) as Partial<Record<keyof ImportOptions, unknown>>;
  if (typeof player !== 'string' || !username.test(player)) {
    throw new ServiceError('bad-username', 'That is not a valid Chess.com username.');
  }
  const options: ImportOptions = {
    player,
    from: parseDay(from),
    to: parseDay(to),
    speeds: chesscomSpeeds.filter((speed) => Array.isArray(speeds) && speeds.includes(speed)),
  };
  if (options.from && options.to && options.from > options.to) {
    throw new ServiceError('bad-import', 'The first date must not be after the last one.');
  }
  if (options.speeds.length === 0) {
    throw new ServiceError('bad-import', 'Choose at least one time control.');
  }
  return options;
}

function parseDay(day: unknown): string {
  if (day === undefined || day === '') return '';
  if (typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(day))) {
    return day;
  }
  throw new ServiceError('bad-import', 'That is not a valid date.');
}

function toImported(
  game: ChesscomGame,
  player: string,
  speed: ChesscomSpeed,
): ImportedGame | undefined {
  const side = (['white', 'black'] as const).find(
    (side) => game[side].username.toLowerCase() === player.toLowerCase(),
  );
  const moves = side && openingMoves(game);
  if (!moves) return undefined;
  const winner =
    game.white.result === 'win' ? 'white' : game.black.result === 'win' ? 'black' : 'none';
  return { id: game.uuid, side, speed, winner, moves };
}

/** Whether the month was over when downloaded, and the date range left none of it out. */
function isWholeMonth(month: string, from: string, to: string, downloadedAt: number): boolean {
  const [year, number] = month.split('-').map(Number) as [number, number];
  const lastDay = new Date(Date.UTC(year, number, 0)).toISOString().slice(0, 10);
  // A day's margin, in case Chess.com lists games late.
  const isOver = downloadedAt >= Date.UTC(year, number, 2);
  return isOver && (!from || from <= `${month}-01`) && (!to || to >= lastDay);
}
