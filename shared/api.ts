/** What the server sends to the client. Types only, so neither side depends on the other. */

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
