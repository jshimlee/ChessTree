import { describe, expect, it } from 'vitest';
import type { ExplorerMove } from '../../../shared/api.ts';
import { canExpand, findExpansion, type PlayedMove, unansweredPositions } from './expansion.ts';
import { START_KEY } from './position.ts';
import { createRepertoire } from './repertoire.ts';
import { keyAfter, line, withLines } from './testing.ts';
import type { PositionKey, Repertoire } from './types.ts';

const white = createRepertoire('White', 'white');
const black = createRepertoire('Black', 'black');

/**
 * Searches with the games given for each line, like `{ 'e4 e5': { Nf3: 10 } }`.
 * Returns the move found and which positions were looked up.
 */
async function search(
  repertoire: Repertoire,
  games: Record<string, Record<string, number>>,
  known?: Map<PositionKey, readonly PlayedMove[]>,
) {
  const byKey = new Map(
    Object.entries(games).map(([sans, moves]) => [sans ? keyAfter(sans) : START_KEY, moves]),
  );
  const asked: PositionKey[] = [];
  const progress: number[] = [];
  const move = await findExpansion(
    repertoire,
    async (key) => {
      asked.push(key);
      return Object.entries(byKey.get(key) ?? {}).map(
        ([san, count]): ExplorerMove => ({ san, white: count, draws: 0, black: 0 }),
      );
    },
    known,
    (lookedUp) => progress.push(lookedUp),
  );
  return { move, asked, progress };
}

const last = (sans: string) => line(sans).at(-1);

describe('canExpand', () => {
  it('needs a position with the opponent to move', () => {
    expect(canExpand(white)).toBe(false);
    expect(canExpand(withLines(white, 'e4'))).toBe(true);
    expect(canExpand(black)).toBe(true);
  });
});

describe('unansweredPositions', () => {
  it("finds leaves after the opponent's move", () => {
    const lines = ['e4 e5 Nf3', 'e4 c5'];
    expect(unansweredPositions(withLines(white, ...lines))).toEqual([keyAfter('e4 c5')]);
    expect(unansweredPositions(withLines(black, ...lines))).toEqual([keyAfter('e4 e5 Nf3')]);
  });

  it('leaves out an empty repertoire and finished games', () => {
    expect(unansweredPositions(white)).toEqual([]);
    expect(unansweredPositions(withLines(white, 'f3 e5 g4 Qh4#'))).toEqual([]);
  });
});

describe('findExpansion', () => {
  it('extends a leaf', async () => {
    const { move, progress } = await search(withLines(white, 'e4 e5 Nf3'), {
      '': { e4: 100 },
      e4: { e5: 90, c5: 10 },
      'e4 e5': { Nf3: 80, Nc3: 10 },
      'e4 e5 Nf3': { Nc6: 60, d6: 20 },
    });
    expect(move).toEqual(last('e4 e5 Nf3 Nc6'));
    expect(progress).toEqual([1, 2]);
  });

  it('fills a gap in the middle of a line, and stops once nothing can beat it', async () => {
    const { move, asked } = await search(withLines(white, 'e4 e5 Nf3 Nc6 Bb5'), {
      '': { e4: 100 },
      e4: { e5: 50, c5: 30, e6: 20 },
      'e4 e5': { Nf3: 15, Nc3: 35 },
      'e4 e5 Nf3': { Nc6: 15 },
      'e4 e5 Nf3 Nc6 Bb5': { a6: 15 },
    });
    expect(move).toEqual(last('e4 c5'));
    // 50 games may follow 1... e5, so the position after 2. Nf3 is still worth a look.
    expect(asked).toEqual([keyAfter('e4'), keyAfter('e4 e5 Nf3')]);
  });

  it('asks only about new positions when given what is known', async () => {
    const games = {
      e4: { e5: 50, c5: 30 },
      'e4 e5 Nf3': { Nc6: 40, d6: 10 },
      'e4 e5 Nf3 Nc6 Bb5': { a6: 35 },
    };
    const known = new Map<PositionKey, readonly PlayedMove[]>();
    const before = withLines(white, 'e4 e5 Nf3');
    expect((await search(before, games, known)).move).toEqual(last('e4 e5 Nf3 Nc6'));

    const extended = await search(withLines(before, 'e4 e5 Nf3 Nc6 Bb5'), games, known);
    expect(extended.move).toEqual(last('e4 e5 Nf3 Nc6 Bb5 a6'));
    expect(extended.asked).toEqual([keyAfter('e4 e5 Nf3 Nc6 Bb5')]);

    // As after a deletion.
    const shortened = await search(withLines(white, 'e4'), games, known);
    expect(shortened.move).toEqual(last('e4 e5'));
    expect(shortened.asked).toEqual([]);
  });

  it("finds the opponent's first move for an empty repertoire", async () => {
    const { move } = await search(black, { '': { d4: 30, e4: 60 } });
    expect(move).toEqual(last('e4'));
  });

  it('caps games from other move orders at the position before', async () => {
    // Most games reach the position after 1. Nf3 d5 2. d4 by another move order.
    const { move } = await search(withLines(white, 'Nf3 d5 d4', 'e4'), {
      e4: { e5: 60 },
      Nf3: { d5: 90, c5: 10 },
      'Nf3 d5 d4': { Nf6: 5000, e6: 3000 },
    });
    // Nf6 gets 5/8 of 90 games, fewer than the 60 of e5.
    expect(move).toEqual(last('e4 e5'));
  });

  it('follows a reply that transposes to a position in the repertoire', async () => {
    // 1. c4 e6 2. Nc3 d5 is not in the repertoire as a move, but its position is.
    const repertoire = withLines(white, 'd4 d5 c4 e6 Nc3', 'c4 e6 d4');
    const { move } = await search(repertoire, {
      '': { c4: 100, d4: 1 },
      c4: { e6: 100 },
      'c4 e6': { d4: 100 },
      'c4 e6 d4': { d5: 90, Nf6: 10 },
      'c4 e6 d4 d5': { Nc3: 90 },
      'c4 e6 d4 d5 Nc3': { Nf6: 70, c5: 20 },
    });
    expect(move).toEqual(last('c4 e6 d4 d5 Nc3 Nf6'));
  });

  it('follows a covered reply too rare to be listed', async () => {
    const replies = ['e5', 'd5', 'c5', 'e6', 'c6', 'g6', 'd6', 'b6', 'Nf6', 'Nc6', 'a6', 'f5'];
    const repertoire = withLines(white, 'e4 h5 d4', ...replies.map((san) => `e4 ${san}`));
    const { move } = await search(repertoire, {
      e4: Object.fromEntries(replies.map((san) => [san, 20])),
      'e4 h5 d4': { e5: 6, d5: 4 },
    });
    expect(move).toEqual(last('e4 h5 d4 e5'));
  });

  it('copes with loops and finished games', async () => {
    const loop = withLines(white, 'Nf3 Nf6 Ng1 Ng8');
    const { move } = await search(loop, {
      '': { Nf3: 10 },
      Nf3: { Nf6: 10 },
      'Nf3 Nf6': { Ng1: 10 },
      'Nf3 Nf6 Ng1': { Ng8: 10 },
    });
    expect(move).toBeUndefined();

    const mate = await search(withLines(black, 'f3 e5 g4 Qh4#'), {
      '': { f3: 9 },
      f3: { e5: 9 },
      'f3 e5': { g4: 9 },
      'f3 e5 g4': { 'Qh4#': 9 },
    });
    expect(mate.move).toBeUndefined();
    expect(mate.asked).toEqual([START_KEY, keyAfter('f3 e5')]);
  });
});
