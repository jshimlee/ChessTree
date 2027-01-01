import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { keyToFen, playMoves, positionKey, START_KEY } from './position.ts';

function keyAfter(...moves: string[]) {
  const chess = new Chess();
  for (const move of moves) chess.move(move);
  return positionKey(chess);
}

describe('positionKey', () => {
  it('merges transpositions', () => {
    expect(keyAfter('d4', 'Nf6', 'c4')).toBe(keyAfter('c4', 'Nf6', 'd4'));
  });

  it('ignores move counters, so a loop returns to the start', () => {
    expect(keyAfter('Nf3', 'Nf6', 'Ng1', 'Ng8')).toBe(START_KEY);
  });

  it('distinguishes castling rights', () => {
    expect(keyAfter('e4', 'e5', 'Ke2', 'Ke7', 'Ke1', 'Ke8')).not.toBe(keyAfter('e4', 'e5'));
  });

  it('omits the en passant square when no pawn can capture', () => {
    expect(keyAfter('e4').split(' ')[3]).toBe('-');
  });

  it('keeps the en passant square when a capture is legal', () => {
    expect(keyAfter('e4', 'a6', 'e5', 'd5').split(' ')[3]).toBe('d6');
  });

  it('omits the en passant square when the capturing pawn is pinned', () => {
    const chess = new Chess('4r1k1/3p4/8/4P3/8/8/8/4K3 b - - 0 1');
    chess.move('d5');
    expect(positionKey(chess).split(' ')[3]).toBe('-');
  });

  it('round trips through a FEN', () => {
    const key = keyAfter('e4', 'a6', 'e5', 'd5');
    expect(positionKey(new Chess(keyToFen(key)))).toBe(key);
  });
});

describe('playMoves', () => {
  it('plays each move from where the last one ended', () => {
    const moves = playMoves(keyAfter('e4'), ['e5', 'Nf3']);
    expect(moves.map((move) => move.uci)).toEqual(['e7e5', 'g1f3']);
    expect(moves[1]!.to).toBe(keyAfter('e4', 'e5', 'Nf3'));
  });

  it('stops before an illegal move', () => {
    expect(playMoves(START_KEY, ['e4', 'e4', 'e5'])).toHaveLength(1);
  });
});
