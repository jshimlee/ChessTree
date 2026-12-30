import type { EngineResult, ExplorerFilter, ExplorerResult } from '../../shared/api.ts';
import type { Cache } from './cache.ts';
import { ServiceError } from './errors.ts';
import { filterKey } from './filter.ts';
import type { LichessClient } from './lichess.ts';
import { parsePosition, toSan } from './position.ts';
import type { Engine } from './stockfish.ts';

const LINE_COUNT = 3;
const MAX_LINE_MOVES = 12;
/** The database keeps growing, so refresh explorer results now and then. */
const EXPLORER_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export interface Services {
  explore(fen: unknown, filter: ExplorerFilter, signal: AbortSignal): Promise<ExplorerResult>;
  evaluate(fen: unknown, signal: AbortSignal): Promise<EngineResult>;
}

export function createServices(cache: Cache, lichess: LichessClient, engine: Engine): Services {
  return {
    async explore(fen, filter, signal) {
      const position = parsePosition(fen);
      const kind = `explorer:${filterKey(filter)}`;
      const cached = cache.get<ExplorerResult>(kind, position.key);
      if (cached && Date.now() - cached.savedAt < EXPLORER_MAX_AGE_MS) return cached.value;
      try {
        const result = await lichess.explore(position.fen, filter, signal);
        cache.set(kind, position.key, result);
        return result;
      } catch (error) {
        // Old numbers are more useful than none.
        if (cached && error instanceof ServiceError) return cached.value;
        throw error;
      }
    },

    async evaluate(fen, signal) {
      const position = parsePosition(fen);
      const cached = cache.get<EngineResult>('engine', position.key);
      if (cached) return cached.value;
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

      const cloud = await lichess
        .cloudEval(position.fen, lineCount, signal)
        .catch((error: unknown) => {
          // Any Lichess trouble is a reason to use the local engine instead.
          if (error instanceof ServiceError) return undefined;
          throw error;
        });
      // Lichess sometimes has only the best line, which is not enough.
      if (cloud && cloud.lines.length >= lineCount) return save('lichess', cloud);
      return save('stockfish', await engine.analyze(position.fen, lineCount, signal));
    },
  };
}
