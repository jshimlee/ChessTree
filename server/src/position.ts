import { Chess } from 'chess.js';
import { ServiceError } from './errors.ts';

export interface Position {
  /** Without move counters, so transpositions share cached results. */
  key: string;
  fen: string;
  legalMoves: number;
}

/** Validates and normalizes a FEN. Nothing from a request goes further without this. */
export function parsePosition(fen: unknown): Position {
  try {
    const chess = new Chess(String(fen));
    const key = chess.fen().split(' ').slice(0, 4).join(' ');
    return { key, fen: `${key} 0 1`, legalMoves: chess.moves().length };
  } catch {
    throw new ServiceError('bad-position', 'This position is not valid.');
  }
}

/** Lichess writes castling as the king capturing its own rook. */
const castling: Record<string, string> = { e1h1: 'e1g1', e1a1: 'e1c1', e8h8: 'e8g8', e8a8: 'e8c8' };

/** Converts engine moves to algebraic notation, stopping at the first that does not fit. */
export function toSan(fen: string, uciMoves: readonly string[]): string[] {
  const chess = new Chess(fen);
  const sans: string[] = [];
  for (const uci of uciMoves) {
    const isKing = chess.get(uci.slice(0, 2) as 'e1')?.type === 'k';
    const move = (isKing && castling[uci]) || uci;
    try {
      const { san } = chess.move({
        from: move.slice(0, 2),
        to: move.slice(2, 4),
        promotion: move[4],
      });
      sans.push(san);
    } catch {
      break;
    }
  }
  return sans;
}
