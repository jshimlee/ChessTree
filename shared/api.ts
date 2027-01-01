/** What the client and server send each other. */

export const databases = ['lichess', 'masters', 'player'] as const;
export type Database = (typeof databases)[number];

export const speeds = ['bullet', 'blitz', 'rapid', 'classical'] as const;
export type Speed = (typeof speeds)[number];

/** Each group runs from its rating up to the next one. */
export const ratings = ['0', '1000', '1200', '1400', '1600', '1800', '2000', '2200', '2500'] as const;
export type Rating = (typeof ratings)[number];

/** Chess.com has no classical. Its daily games are left out. */
export const chesscomSpeeds = ['bullet', 'blitz', 'rapid'] as const satisfies Speed[];
export type ChesscomSpeed = (typeof chesscomSpeeds)[number];

/** What a username looks like on Lichess and Chess.com. Works as an HTML `pattern` too. */
export const USERNAME = '[a-zA-Z0-9][a-zA-Z0-9_\\-]{1,29}';

/** Which games the explorer counts. Master games have no speeds, and only Lichess games have ratings. */
export interface ExplorerFilter {
  database: Database;
  speeds: Speed[];
  ratings: Rating[];
}

/** The last three only apply to the player database. */
export interface ExplorerQuery extends ExplorerFilter {
  /** Usernames of the player whose games to count, added together. Empty when there is none. */
  lichessPlayer: string;
  chesscomPlayer: string;
  /** The side the player had. */
  side: 'white' | 'black';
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
  /** Lichess is still collecting the player's games, so ask again for fuller numbers. */
  indexing?: boolean;
  /** Why some games are missing. Written for the user. */
  notice?: string;
}

export interface ImportOptions {
  player: string;
  /** First and last day, like `2026-05-31`, in UTC. Empty for no limit. */
  from: string;
  to: string;
  speeds: ChesscomSpeed[];
}

export interface ImportStatus {
  player: string;
  /** `waiting` is a pause that Chess.com asked for. */
  state: 'running' | 'waiting' | 'done' | 'failed' | 'cancelled';
  monthsDone: number;
  /** Zero until known. */
  monthsTotal: number;
  gamesAdded: number;
  /** Why it failed. Written for the user. */
  message?: string;
}

export interface ChesscomStatus {
  /** How many of the player's games have been imported. */
  games: number;
  /** The current or most recent import since the server started, whoever it was for. */
  import: ImportStatus | null;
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

export interface SavedMove {
  /** Position keys, which are FENs without the counters. */
  from: string;
  to: string;
  uci: string;
  san: string;
}

/** A repertoire as it is sent and stored. */
export interface SavedRepertoire {
  id: string;
  name: string;
  side: 'white' | 'black';
  /** Whether this version has been exported, or has nothing to export yet. */
  exported: boolean;
  /** In the order they were added. */
  moves: SavedMove[];
}

export type ErrorCode =
  | 'bad-position'
  | 'bad-username'
  | 'bad-import'
  | 'bad-repertoire'
  | 'unknown-player'
  | 'import-running'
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
