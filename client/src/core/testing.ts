import { playMove, START_KEY } from './position.ts';
import { addLine } from './repertoire.ts';
import type { MoveGraph, PositionKey, Repertoire, RepertoireMove } from './types.ts';

/** Test helper: turns `"e4 e5 Nf3"` into moves from the start. */
export function line(sans: string): RepertoireMove[] {
  let position = START_KEY;
  return sans.split(' ').map((san) => {
    const move = playMove(position, san);
    if (!move) throw new Error(`Illegal move ${san} in "${sans}"`);
    position = move.to;
    return move;
  });
}

export function keyAfter(sans: string): PositionKey {
  return line(sans).at(-1)!.to;
}

export function withLines(repertoire: Repertoire, ...lines: string[]): Repertoire {
  return lines.reduce((result, sans) => addLine(result, line(sans)), repertoire);
}

/** Order-independent contents, for equality checks. */
export function contents({ positions, moves }: MoveGraph) {
  return { positions: [...positions].sort(), moves: [...moves.values()].sort((a, b) => (a.id < b.id ? -1 : 1)) };
}
