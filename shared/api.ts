/** What the client and server send each other. */

export const databases = ['lichess', 'masters'] as const;
export type Database = (typeof databases)[number];

export const speeds = ['bullet', 'blitz', 'rapid', 'classical'] as const;
export type Speed = (typeof speeds)[number];

/** Each group runs from its rating up to the next one. */
export const ratings = ['0', '1000', '1200', '1400', '1600', '1800', '2000', '2200', '2500'] as const;
export type Rating = (typeof ratings)[number];

/** Which games the explorer counts. Speeds and ratings only apply to Lichess games. */
export interface ExplorerFilter {
  database: Database;
  speeds: Speed[];
  ratings: Rating[];
}

export interface ExplorerMove {
  san: string;
  /** Games won by White, drawn, and won by Black. */
  white: number;
  draws: number;
  black: number;
}

export interface ExplorerResult {
  opening: { eco: string; name: string } | null;
  moves: ExplorerMove[];
}

export type EngineScore =
  /** Centipawns, positive when White is better. */
  | { cp: number }
  /** Moves until mate, positive when White mates. */
  | { mate: number };

export interface EngineLine {
  score: EngineScore;
  /** In algebraic notation. */
  moves: string[];
}

export interface EngineResult {
  source: 'lichess' | 'stockfish';
  depth: number;
  /** Best first. */
  lines: EngineLine[];
}

export type ErrorCode =
  | 'bad-position'
  | 'game-over'
  | 'token-missing'
  | 'token-rejected'
  | 'rate-limited'
  | 'unreachable'
  | 'engine-failed';

export interface ErrorResult {
  code: ErrorCode;
  /** Written for the user. */
  message: string;
}
