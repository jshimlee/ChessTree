import { describe, expect, it } from 'vitest';
import { currentPosition, emptyLine, goTo, openPosition, play, withoutPositions } from './line.ts';
import { START_KEY } from './position.ts';
import { keyAfter, line } from './testing.ts';

const played = line('e4 e5 Nf3').reduce(play, emptyLine);

describe('line', () => {
  it('stays within bounds', () => {
    expect(currentPosition(goTo(played, -1))).toBe(START_KEY);
    expect(goTo(played, 9).cursor).toBe(3);
  });

  it('keeps later moves when the next move is replayed', () => {
    expect(play(goTo(played, 1), played.moves[1]!)).toEqual(goTo(played, 2));
  });

  it('replaces later moves when a different move is played', () => {
    const result = play(goTo(played, 1), line('e4 c5')[1]!);
    expect(result.moves.map((move) => move.san)).toEqual(['e4', 'c5']);
    expect(result.cursor).toBe(2);
  });

  it('keeps the line when opening a position on it', () => {
    const path = line('e4 e5');
    expect(openPosition(played, keyAfter('e4 e5'), path)).toEqual(goTo(played, 2));
    expect(openPosition(played, START_KEY, [])).toEqual(goTo(played, 0));
  });

  it('switches to the given path when opening a position elsewhere', () => {
    const path = line('d4 d5');
    expect(openPosition(played, keyAfter('d4 d5'), path)).toEqual({ moves: path, cursor: 2 });
  });

  it('is cut before a removed position', () => {
    const result = withoutPositions(played, new Set([keyAfter('e4 e5')]));
    expect(result.moves.map((move) => move.san)).toEqual(['e4']);
    expect(currentPosition(result)).toBe(keyAfter('e4'));
  });
});
