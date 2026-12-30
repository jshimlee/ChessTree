import { START_KEY } from './position.ts';
import type { PositionKey, RepertoireMove } from './types.ts';

/** The moves shown on the board, from the start, and how many have been played. */
export interface Line {
  readonly moves: readonly RepertoireMove[];
  readonly cursor: number;
}

export const emptyLine: Line = { moves: [], cursor: 0 };

export function currentPosition(line: Line): PositionKey {
  return line.moves[line.cursor - 1]?.to ?? START_KEY;
}

export function goTo(line: Line, cursor: number): Line {
  return { ...line, cursor: Math.max(0, Math.min(cursor, line.moves.length)) };
}

/** Replaying the next move keeps the moves after it; any other move replaces them. */
export function play(line: Line, move: RepertoireMove): Line {
  if (line.moves[line.cursor]?.id === move.id) return goTo(line, line.cursor + 1);
  const moves = [...line.moves.slice(0, line.cursor), move];
  return { moves, cursor: moves.length };
}

/** Cuts the line just before the first removed position. */
export function withoutPositions(line: Line, removed: ReadonlySet<PositionKey>): Line {
  const index = line.moves.findIndex((move) => removed.has(move.to));
  return index === -1 ? line : goTo({ ...line, moves: line.moves.slice(0, index) }, line.cursor);
}

/** Goes to a position, keeping the current line if it already passes through it. */
export function openPosition(line: Line, key: PositionKey, path: readonly RepertoireMove[]): Line {
  if (path.length === 0) return goTo(line, 0);
  const index = line.moves.findIndex((move) => move.to === key);
  return index === -1 ? { moves: path, cursor: path.length } : goTo(line, index + 1);
}
