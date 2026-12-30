import { describe, expect, it } from 'vitest';
import { START_KEY } from './position.ts';
import { addLine, createRepertoire, deletePosition, movesFrom, positionsRemovedWith } from './repertoire.ts';
import { keyAfter, line, withLines } from './testing.ts';

const empty = createRepertoire('Test', 'white');
const sans = (key: string, repertoire = empty) => movesFrom(repertoire, key).map((move) => move.san);

describe('addLine', () => {
  it('merges transpositions into one position with both incoming moves', () => {
    const repertoire = withLines(empty, 'd4 Nf6 c4', 'c4 Nf6 d4');
    expect(repertoire.positions.size).toBe(6);
    expect(repertoire.moves.size).toBe(6);
    const merged = keyAfter('d4 Nf6 c4');
    const incoming = [...repertoire.moves.values()].filter((move) => move.to === merged);
    expect(incoming.map((move) => move.san)).toEqual(['c4', 'd4']);
  });

  it('allows several moves from one position', () => {
    expect(sans(START_KEY, withLines(empty, 'e4', 'd4', 'c4'))).toEqual(['e4', 'd4', 'c4']);
  });

  it('returns the same object when nothing is new', () => {
    const repertoire = withLines(empty, 'e4 e5');
    expect(addLine(repertoire, line('e4'))).toBe(repertoire);
  });

  it('does not change the original', () => {
    withLines(empty, 'e4');
    expect(empty.moves.size).toBe(0);
  });

  it('rejects a line that is not connected', () => {
    expect(() => addLine(empty, line('e4 e5').slice(1))).toThrow();
  });
});

describe('deletePosition', () => {
  it('removes everything after the position', () => {
    const result = deletePosition(withLines(empty, 'e4 e5 Nf3', 'e4 c5'), keyAfter('e4 e5'));
    expect([...result.positions].sort()).toEqual([START_KEY, keyAfter('e4'), keyAfter('e4 c5')].sort());
    expect(result.moves.size).toBe(2);
  });

  it('keeps positions reachable through a transposition', () => {
    const repertoire = withLines(empty, 'd4 Nf6 c4 e6', 'c4 Nf6 d4');
    const result = deletePosition(repertoire, keyAfter('d4'));
    expect(result.positions.has(keyAfter('d4 Nf6'))).toBe(false);
    expect(result.positions.has(keyAfter('d4 Nf6 c4 e6'))).toBe(true);
    expect(result.moves.size).toBe(4);
  });

  it('removes a loop that is cut off from the start', () => {
    const repertoire = withLines(empty, 'e4 e5 Nf3 Nf6 Ng1 Ng8');
    expect(positionsRemovedWith(repertoire, keyAfter('e4')).size).toBe(repertoire.positions.size - 1);
    expect(deletePosition(repertoire, keyAfter('e4')).moves.size).toBe(0);
  });

  it('removes the move that loops back to the start', () => {
    const repertoire = withLines(empty, 'Nf3 Nf6 Ng1 Ng8');
    const result = deletePosition(repertoire, keyAfter('Nf3 Nf6 Ng1'));
    expect(result.positions.size).toBe(3);
    expect(result.moves.size).toBe(2);
  });

  it('refuses to delete the start', () => {
    expect(() => deletePosition(empty, START_KEY)).toThrow();
  });
});
