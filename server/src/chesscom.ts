import { Chess, DEFAULT_POSITION } from 'chess.js';
import { ServiceError } from './errors.ts';
import type { GameMove } from './games.ts';

const API_URL = 'https://api.chess.com/pub/player';
const USER_AGENT = 'chess-repertoire-trainer (self-hosted)';
/** A busy month is several megabytes. */
const TIMEOUT_MS = 60_000;
/** Twenty moves by each side. */
const MAX_PLIES = 40;

/** The parts of a Chess.com game that the app uses. */
export interface ChesscomGame {
  uuid: string;
  pgn?: string;
  /** In seconds. */
  end_time: number;
  time_class: string;
  /** `chess`, or the name of a variant. */
  rules: string;
  initial_setup?: string;
  white: { username: string; result: string };
  black: { username: string; result: string };
}

export interface ChesscomClient {
  /** Months in which the player finished games, like `2026-05`, oldest first. */
  months(player: string, signal: AbortSignal): Promise<string[]>;
  games(player: string, month: string, signal: AbortSignal): Promise<ChesscomGame[]>;
}

/** Chess.com limits parallel requests, so callers must wait for each answer. */
export function createChesscomClient(fetchImpl: typeof fetch = fetch): ChesscomClient {
  async function request<T>(player: string, path: string, signal: AbortSignal): Promise<T> {
    try {
      const response = await fetchImpl(
        `${API_URL}/${encodeURIComponent(player.toLowerCase())}/games/${path}`,
        {
          headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
          signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
        },
      );
      if (response.status === 404 || response.status === 410) {
        throw new ServiceError('unknown-player', `Chess.com has no player called ${player}.`);
      }
      if (response.status === 429) {
        throw new ServiceError('rate-limited', 'Chess.com is limiting requests. Try again later.');
      }
      if (!response.ok) throw new Error(`Status ${response.status}`);
      return (await response.json()) as T;
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof ServiceError) throw error;
      throw new ServiceError('unreachable', 'Chess.com could not be reached.');
    }
  }

  return {
    async months(player, signal) {
      const { archives } = await request<{ archives: string[] }>(player, 'archives', signal);
      return archives.flatMap((url) => {
        const match = /\/(\d{4})\/(\d{2})$/.exec(url);
        return match ? [`${match[1]}-${match[2]}`] : [];
      });
    },
    async games(player, month, signal) {
      const path = month.replace('-', '/');
      return (await request<{ games: ChesscomGame[] }>(player, path, signal)).games;
    },
  };
}

/** The opening moves of a game, or undefined for variants and custom positions. */
export function openingMoves({ rules, initial_setup, pgn }: ChesscomGame): GameMove[] | undefined {
  if (rules !== 'chess' || !pgn) return undefined;
  if (initial_setup && initial_setup !== DEFAULT_POSITION) return undefined;

  const sans = pgn
    .replace(/^\[.*\]$/gm, '')
    .replace(/\{[^}]*\}/g, '')
    .split(/\s+/)
    .filter((token) => token && !/^(\d+\.+|1-0|0-1|1\/2-1\/2|\*)$/.test(token))
    .slice(0, MAX_PLIES);
  const chess = new Chess();
  try {
    return sans.map((san) => {
      const position = chess.fen().split(' ').slice(0, 4).join(' ');
      return { position, san: chess.move(san).san };
    });
  } catch {
    return undefined;
  }
}
