import { Chess, DEFAULT_POSITION } from 'chess.js';
import type { MoveId, PositionKey, RepertoireMove, Side } from './types.ts';

/**
 * Identifies a position by placement, side to move, castling rights and en
 * passant square. chess.js only writes the en passant square when a capture is
 * legal, which is the rule we need for transpositions to merge.
 */
export function positionKey(chess: Chess): PositionKey {
  return chess.fen().split(' ').slice(0, 4).join(' ');
}

export const START_KEY: PositionKey = positionKey(new Chess(DEFAULT_POSITION));

export function turnOf(key: PositionKey): Side {
  return key.split(' ')[1] === 'w' ? 'white' : 'black';
}

/** Restores a full FEN, with placeholder counters, from a key. */
export function keyToFen(key: PositionKey): string {
  return `${key} 0 1`;
}

/**
 * Derived from content rather than generated, so a move keeps its ID when it is
 * deleted and re-added or exported and re-imported.
 */
export function moveId(from: PositionKey, uci: string): MoveId {
  return `${from}|${uci}`;
}

export interface BoardMove {
  from: string;
  to: string;
  promotion?: string;
}

/** Plays a move given as SAN or as squares. Returns undefined if it is not legal. */
export function playMove(from: PositionKey, move: string | BoardMove): RepertoireMove | undefined {
  const chess = new Chess(keyToFen(from));
  try {
    const { lan, san } = chess.move(move);
    return { id: moveId(from, lan), from, to: positionKey(chess), uci: lan, san };
  } catch {
    return undefined;
  }
}
