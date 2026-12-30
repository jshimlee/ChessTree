import type { EngineResult, ExplorerMove, ExplorerQuery, ExplorerResult } from '../../shared/api.ts';
import type { Cache } from './cache.ts';
import { ServiceError } from './errors.ts';
import { filterKey } from './filter.ts';
import type { GameStore } from './games.ts';
import type { LichessClient } from './lichess.ts';
import { parsePosition, type Position, toSan } from './position.ts';
import type { Engine } from './stockfish.ts';

const LINE_COUNT = 3;
const MAX_LINE_MOVES = 12;
/** How long to remember that the Lichess cloud lacks a position. It keeps growing too. */
const CLOUD_MISSING_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
/** The database keeps growing, so refresh explorer results now and then. */
const EXPLORER_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
/** Players want to see the games they just played. */
const PLAYER_MAX_AGE_MS = 60 * 60 * 1000;

export interface Services {
  explore(fen: unknown, filter: ExplorerQuery, signal: AbortSignal): Promise<ExplorerResult>;
  evaluate(fen: unknown, signal: AbortSignal): Promise<EngineResult>;
}

export function createServices(
  cache: Cache,
  lichess: LichessClient,
  engine: Engine,
  games: GameStore,
): Services {
  async function exploreLichess(
    position: Position,
    filter: ExplorerQuery,
    signal: AbortSignal,
  ): Promise<ExplorerResult> {
    const maxAge = filter.database === 'player' ? PLAYER_MAX_AGE_MS : EXPLORER_MAX_AGE_MS;
    const kind = `explorer:${filterKey(filter)}`;
    const cached = cache.get<ExplorerResult>(kind, position.key);
    if (cached && Date.now() - cached.savedAt < maxAge) return cached.value;
    try {
      const result = await lichess.explore(position.fen, filter, signal);
      if (!result.indexing) cache.set(kind, position.key, result);
      return result;
    } catch (error) {
      // Old numbers are more useful than none.
      if (cached && error instanceof ServiceError) return cached.value;
      throw error;
    }
  }

  return {
    async explore(fen, filter, signal) {
      const position = parsePosition(fen);
      const { database, lichessPlayer, chesscomPlayer, side, speeds } = filter;
      if (database !== 'player') return exploreLichess(position, filter, signal);
      if (!lichessPlayer && !chesscomPlayer) {
        throw new ServiceError('bad-username', 'Enter a valid username on the Account screen.');
      }
      if (!chesscomPlayer) return exploreLichess(position, filter, signal);

      const imported = games.movesFrom(position.key, chesscomPlayer, side, speeds);
      let result: ExplorerResult = { opening: null, moves: [] };
      if (lichessPlayer) {
        try {
          result = await exploreLichess(position, filter, signal);
        } catch (error) {
          // The imported games are here whatever happens to Lichess.
          if (!(error instanceof ServiceError)) throw error;
          result.notice = `Only Chess.com games are shown. ${error.message}`;
        }
      }
      return { ...result, moves: addMoves(result.moves, imported) };
    },

    async evaluate(fen, signal) {
      const position = parsePosition(fen);
      const cached = cache.get<EngineResult>('engine', position.key);
      const missing = cache.get<true>('cloud-missing', position.key);
      const isMissing = !!missing && Date.now() - missing.savedAt < CLOUD_MISSING_MAX_AGE_MS;
      // A local result from when Lichess was unavailable is worth another try.
      if (cached && (cached.value.source === 'lichess' || isMissing)) return cached.value;
      if (position.legalMoves === 0) {
        throw new ServiceError('game-over', 'The game is over in this position.');
      }

      const lineCount = Math.min(LINE_COUNT, position.legalMoves);
      const save = (
        source: EngineResult['source'],
        { depth, lines }: Awaited<ReturnType<Engine['analyze']>>,
      ) => {
        const result: EngineResult = {
          source,
          depth,
          lines: lines.map(({ score, uciMoves }) => ({
            score,
            moves: toSan(position.fen, uciMoves.slice(0, MAX_LINE_MOVES)),
          })),
        };
        cache.set('engine', position.key, result);
        return result;
      };

      try {
        const cloud = await lichess.cloudEval(position.fen, lineCount, signal);
        // Lichess sometimes has only the best line, which is not enough.
        if (cloud && cloud.lines.length >= lineCount) return save('lichess', cloud);
        cache.set('cloud-missing', position.key, true);
      } catch (error) {
        // Any Lichess trouble is a reason to use the local engine instead.
        if (!(error instanceof ServiceError)) throw error;
      }
      if (cached) return cached.value;
      return save('stockfish', await engine.analyze(position.fen, lineCount, signal));
    },
  };
}

/** Adds up the games of moves in both lists, most played first. */
function addMoves(first: readonly ExplorerMove[], second: readonly ExplorerMove[]): ExplorerMove[] {
  const total = new Map<string, ExplorerMove>();
  for (const move of [...first, ...second]) {
    const { white, draws, black } = total.get(move.san) ?? { white: 0, draws: 0, black: 0 };
    total.set(move.san, {
      san: move.san,
      white: white + move.white,
      draws: draws + move.draws,
      black: black + move.black,
    });
  }
  const games = ({ white, draws, black }: ExplorerMove) => white + draws + black;
  return [...total.values()].sort((a, b) => games(b) - games(a));
}
