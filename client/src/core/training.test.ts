import { describe, expect, it } from 'vitest';
import loopPgn from '../../../examples/loop-black.pgn?raw';
import transpositionsPgn from '../../../examples/transpositions-white.pgn?raw';
import { importPgn } from './pgnImport.ts';
import { START_KEY } from './position.ts';
import { createRepertoire, movesFrom } from './repertoire.ts';
import { keyAfter, line, randomKnightRepertoire, withLines } from './testing.ts';
import {
  attempt,
  type Drill,
  pickPath,
  playOpponentMove,
  type Random,
  resultOf,
  retry,
  reveal,
  startDrill,
  turnIn,
} from './training.ts';
import type { Repertoire } from './types.ts';

const white = createRepertoire('White', 'white');
const black = createRepertoire('Black', 'black');

function seeded(seed: number): Random {
  return () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };
}

/** The distinct lines found in many tries, as text. */
function linesFound(repertoire: Repertoire, tries = 300) {
  const random = seeded(1);
  const found = Array.from({ length: tries }, () => pickPath(repertoire, random));
  return new Set(found.map((path) => path?.map((move) => move.san).join(' ')));
}

describe('pickPath', () => {
  it.each<[string, Repertoire]>([
    ['the transposition example', createRepertoire('', 'white', importPgn(transpositionsPgn).graph)],
    ['the loop example', createRepertoire('', 'black', importPgn(loopPgn).graph)],
    ['a dense random graph', randomKnightRepertoire(1, 25)],
  ])('follows moves from the start to a leaf in %s, repeating nothing', (_, repertoire) => {
    const random = seeded(5);
    for (let i = 0; i < 200; i++) {
      const path = pickPath(repertoire, random)!;
      const visited = [START_KEY, ...path.map((move) => move.to)];
      expect(path.map((move) => move.from)).toEqual(visited.slice(0, -1));
      expect(path.every((move) => repertoire.moves.has(move.id))).toBe(true);
      expect(new Set(visited).size).toBe(visited.length);
      expect(movesFrom(repertoire, visited.at(-1)!)).toEqual([]);
    }
  });

  it('reaches every leaf by every route', () => {
    const repertoire = withLines(white, 'd4 Nf6 c4 e6', 'c4 Nf6 d4', 'e4');
    expect(linesFound(repertoire)).toEqual(new Set(['d4 Nf6 c4 e6', 'c4 Nf6 d4 e6', 'e4']));
  });

  it('escapes a loop on the way to a leaf', () => {
    const repertoire = withLines(white, 'e4 e5 Nf3 Nf6 Ng1 Ng8', 'e4 e5 Nf3 Nf6 Nc3');
    expect(linesFound(repertoire)).toEqual(new Set(['e4 e5 Nf3 Nf6 Nc3']));
  });

  it('still finds a line when every line loops', () => {
    const repertoire = withLines(white, 'Nf3 Nf6 Ng1 Ng8');
    expect(linesFound(repertoire)).toEqual(new Set(['Nf3 Nf6 Ng1']));
  });

  it('skips lines in which the user has no move', () => {
    expect(pickPath(white, seeded(1))).toBeUndefined();
    expect(pickPath(withLines(black, 'e4'), seeded(1))).toBeUndefined();
    expect(linesFound(withLines(black, 'e4', 'd4 d5'))).toEqual(new Set(['d4 d5']));
  });
});

describe('drill', () => {
  const repertoire = withLines(white, 'e4 e5 Nf3 Nc6', 'e4 e5 Bc4', 'd4');
  const path = line('e4 e5 Nf3 Nc6');
  const moveAt = (sans: string) => line(sans).at(-1)!;
  const afterE5 = playOpponentMove(attempt(startDrill('white', path), repertoire, moveAt('e4')));

  it('continues when the move matches the path', () => {
    const drill = attempt(startDrill('white', path), repertoire, moveAt('e4'));
    expect(drill).toMatchObject({ played: 1, feedback: { kind: 'correct' } });
    expect(turnIn(drill)).toBe('opponent');
    expect(turnIn(playOpponentMove(drill))).toBe('user');
  });

  it('accepts another repertoire move, but asks for the path move', () => {
    const drill = attempt(afterE5, repertoire, moveAt('e4 e5 Bc4'));
    expect(drill).toMatchObject({ played: 2, revealed: true, feedback: { kind: 'alternative' } });
    expect(drill.missed.size).toBe(0);
    expect(attempt(drill, repertoire, path[2]!)).toMatchObject({ played: 3, revealed: false });
  });

  it('refuses a move outside the repertoire, then allows a retry or reveal', () => {
    const drill = attempt(afterE5, repertoire, moveAt('e4 e5 Nc3'));
    expect(drill).toMatchObject({ played: 2, revealed: false, feedback: { kind: 'wrong' } });
    expect(retry(drill)).toMatchObject({ revealed: false, feedback: undefined });
    expect(reveal(drill)).toMatchObject({ revealed: true, feedback: undefined });
    expect([...reveal(drill).missed]).toEqual([2]);
  });

  it('does not accept a repertoire move that belongs to another position', () => {
    expect(attempt(startDrill('white', path), repertoire, moveAt('a3')).feedback?.kind).toBe('wrong');
  });

  it('ignores moves out of turn', () => {
    const opponentsTurn = attempt(startDrill('white', path), repertoire, moveAt('e4'));
    expect(attempt(opponentsTurn, repertoire, moveAt('e4 e5'))).toBe(opponentsTurn);
    expect(playOpponentMove(afterE5)).toBe(afterE5);
  });

  it('counts each missed move once', () => {
    let drill: Drill = afterE5;
    for (const san of ['Nc3', 'd3', 'Nc3']) drill = attempt(drill, repertoire, moveAt(`e4 e5 ${san}`));
    drill = playOpponentMove(attempt(drill, repertoire, path[2]!));
    expect(turnIn(drill)).toBe('finished');
    expect(resultOf(drill)).toEqual({ total: 2, correct: 1, missed: [{ ply: 2, move: path[2] }] });
  });

  it('lets the opponent start when the user plays Black', () => {
    expect(turnIn(startDrill('black', path))).toBe('opponent');
    expect(path.at(-1)!.to).toBe(keyAfter('e4 e5 Nf3 Nc6'));
  });
});
