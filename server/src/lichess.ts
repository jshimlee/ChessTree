import type { EngineScore, ExplorerFilter, ExplorerMove, ExplorerResult } from '../../shared/api.ts';
import { ServiceError } from './errors.ts';
import { createSerialQueue } from './serial.ts';

const EXPLORER_URL = 'https://explorer.lichess.org';
const CLOUD_EVAL_URL = 'https://lichess.org/api/cloud-eval';
/** Lichess asks every client to identify itself. */
const USER_AGENT = 'chess-repertoire-trainer (self-hosted)';
const TIMEOUT_MS = 10_000;
/** Lichess asks clients to wait a minute after a 429. */
const COOLDOWN_MS = 60_000;

export interface CloudEval {
  depth: number;
  lines: { score: EngineScore; uciMoves: string[] }[];
}

export interface LichessClient {
  explore(fen: string, filter: ExplorerFilter, signal: AbortSignal): Promise<ExplorerResult>;
  /** Undefined when Lichess has not analyzed the position. */
  cloudEval(fen: string, lines: number, signal: AbortSignal): Promise<CloudEval | undefined>;
}

export function createLichessClient(
  token: string | undefined,
  fetchImpl: typeof fetch = fetch,
): LichessClient {
  // Lichess allows one request at a time per client.
  const enqueue = createSerialQueue();
  /** By host, because the explorer and the main site have separate limits. */
  const blockedUntil = new Map<string, number>();

  function request(
    url: string,
    query: Record<string, string>,
    headers: Record<string, string>,
    signal: AbortSignal,
  ): Promise<Response> {
    const { host } = new URL(url);
    return enqueue(async () => {
      if (Date.now() < (blockedUntil.get(host) ?? 0)) throw rateLimited();
      let response: Response;
      try {
        response = await fetchImpl(`${url}?${new URLSearchParams(query)}`, {
          headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...headers },
          signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
        });
      } catch {
        signal.throwIfAborted();
        throw unreachable();
      }
      if (response.status === 429) {
        blockedUntil.set(host, Date.now() + COOLDOWN_MS);
        throw rateLimited();
      }
      return response;
    }, signal);
  }

  return {
    async explore(fen, { database, speeds, ratings }, signal) {
      if (!token) {
        throw new ServiceError(
          'token-missing',
          'The opening explorer needs a Lichess token. Add LICHESS_TOKEN to the .env file and restart the server. The README has the steps.',
        );
      }
      const response = await request(
        `${EXPLORER_URL}/${database}`,
        {
          fen,
          topGames: '0',
          ...(database === 'lichess' && {
            variant: 'standard',
            recentGames: '0',
            speeds: speeds.join(),
            ratings: ratings.join(),
          }),
        },
        { Authorization: `Bearer ${token}` },
        signal,
      );
      if (response.status === 401 || response.status === 403) {
        throw new ServiceError(
          'token-rejected',
          'Lichess did not accept your token. Create a new one, update LICHESS_TOKEN in the .env file and restart the server.',
        );
      }
      const { opening, moves } = await readJson<ExplorerResult>(response);
      return {
        opening: opening && { eco: opening.eco, name: opening.name },
        moves: moves.map(
          ({ san, white, draws, black }): ExplorerMove => ({ san, white, draws, black }),
        ),
      };
    },

    async cloudEval(fen, lines, signal) {
      const response = await request(CLOUD_EVAL_URL, { fen, multiPv: String(lines) }, {}, signal);
      if (response.status === 404) return undefined;
      const { depth, pvs } = await readJson<{
        depth: number;
        pvs: ({ moves: string } & EngineScore)[];
      }>(response);
      return {
        depth,
        lines: pvs.map((pv) => ({
          score: 'mate' in pv ? { mate: pv.mate } : { cp: pv.cp },
          uciMoves: pv.moves.split(' '),
        })),
      };
    },
  };
}

async function readJson<T>(response: Response): Promise<T> {
  if (!response.ok) throw unreachable();
  try {
    return (await response.json()) as T;
  } catch {
    throw unreachable();
  }
}

const rateLimited = () =>
  new ServiceError('rate-limited', 'Lichess is limiting requests. Try again in about a minute.');

const unreachable = () =>
  new ServiceError('unreachable', 'Lichess could not be reached. Check your connection and try again.');
