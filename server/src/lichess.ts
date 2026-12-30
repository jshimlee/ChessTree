import type { EngineScore, ExplorerMove, ExplorerQuery, ExplorerResult } from '../../shared/api.ts';
import { ServiceError } from './errors.ts';
import { createSerialQueue } from './serial.ts';

const EXPLORER_URL = 'https://explorer.lichess.org';
const CLOUD_EVAL_URL = 'https://lichess.org/api/cloud-eval';
/** Lichess asks every client to identify itself. */
const USER_AGENT = 'chess-repertoire-trainer (self-hosted)';
const TIMEOUT_MS = 10_000;
/** Lichess asks clients to wait a minute after a 429. */
const COOLDOWN_MS = 60_000;
/**
 * Collecting a player's games can take minutes. Stop listening after this long,
 * so that other requests get their turn. Lichess carries on regardless.
 */
const PLAYER_LISTEN_MS = 3_000;

export interface CloudEval {
  depth: number;
  lines: { score: EngineScore; uciMoves: string[] }[];
}

export interface LichessClient {
  explore(fen: string, filter: ExplorerQuery, signal: AbortSignal): Promise<ExplorerResult>;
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

  /** `read` finishes with the response before the next request starts. */
  function request<T>(
    url: string,
    query: Record<string, string>,
    headers: Record<string, string>,
    signal: AbortSignal,
    read: (response: Response) => Promise<T>,
  ): Promise<T> {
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
      return read(response);
    }, signal);
  }

  return {
    async explore(fen, { database, speeds, ratings, lichessPlayer, side }, signal) {
      if (!token) {
        throw new ServiceError(
          'token-missing',
          'The opening explorer needs a Lichess token. Add LICHESS_TOKEN to the .env file and restart the server. The README has the steps.',
        );
      }
      const { opening, moves, indexing } = await request<ExplorerResult>(
        `${EXPLORER_URL}/${database}`,
        {
          fen,
          ...(database !== 'player' && { topGames: '0' }),
          ...(database === 'lichess' && {
            variant: 'standard',
            recentGames: '0',
            speeds: speeds.join(),
            ratings: ratings.join(),
          }),
          ...(database === 'player' && {
            player: lichessPlayer,
            color: side,
            variant: 'standard',
            recentGames: '0',
            speeds: speeds.join(),
          }),
        },
        { Authorization: `Bearer ${token}` },
        signal,
        async (response) => {
          if (response.status === 401 || response.status === 403) {
            throw new ServiceError(
              'token-rejected',
              'Lichess did not accept your token. Create a new one, update LICHESS_TOKEN in the .env file and restart the server.',
            );
          }
          return database === 'player'
            ? readPlayerGames(response, signal)
            : readJson<ExplorerResult>(response);
        },
      );
      return {
        opening: opening && { eco: opening.eco, name: opening.name },
        moves: moves.map(
          ({ san, white, draws, black }): ExplorerMove => ({ san, white, draws, black }),
        ),
        ...(indexing && { indexing }),
      };
    },

    async cloudEval(fen, lines, signal) {
      const query = { fen, multiPv: String(lines) };
      // Optional here, but without it the daily limit is shared with everyone on the same network.
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const found = await request(CLOUD_EVAL_URL, query, headers, signal, async (response) =>
        response.status === 404
          ? undefined
          : readJson<{ depth: number; pvs: ({ moves: string } & EngineScore)[] }>(response),
      );
      if (!found) return undefined;
      const { depth, pvs } = found;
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

/** Lichess sends one result per line, each more complete, until it has all the games. */
async function readPlayerGames(response: Response, signal: AbortSignal): Promise<ExplorerResult> {
  if (response.status === 503) {
    throw new ServiceError(
      'rate-limited',
      'Lichess is busy collecting games for other players. Try again in a few minutes.',
    );
  }
  if (!response.ok || !response.body) throw unreachable();

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let latest = '';
  let unfinished = '';
  let expired = false;
  const stop = () => void reader.cancel().catch(() => {});
  const timer = setTimeout(() => {
    expired = true;
    if (latest) stop();
  }, PLAYER_LISTEN_MS);
  try {
    while (!(expired && latest)) {
      const { done, value } = await reader.read();
      if (done) break;
      const lines = (unfinished + value).split('\n');
      unfinished = lines.pop()!;
      latest = lines.findLast((line) => line.trim()) ?? latest;
    }
    if (!expired && unfinished.trim()) latest = unfinished;
    const result = JSON.parse(latest) as ExplorerResult;
    return expired ? { ...result, indexing: true } : result;
  } catch {
    signal.throwIfAborted();
    throw unreachable();
  } finally {
    clearTimeout(timer);
    stop();
  }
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
