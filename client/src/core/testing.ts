import { Chess } from 'chess.js';
import { keyToFen, playMove, START_KEY } from './position.ts';
import { addLine, createRepertoire } from './repertoire.ts';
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

/** Random knight moves transpose and loop constantly, so this is a worst case. */
export function randomKnightRepertoire(seed: number, lineCount: number): Repertoire {
  const random = (limit: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % limit;
  };
  let repertoire = createRepertoire('Random', 'white');
  for (let i = 0; i < lineCount; i++) {
    const moves: RepertoireMove[] = [];
    let position = START_KEY;
    for (let ply = 0; ply < 8; ply++) {
      const options = new Chess(keyToFen(position))
        .moves()
        .filter((san) => /^N[a-h][1-8]$/.test(san));
      const move = playMove(position, options[random(options.length)]!)!;
      moves.push(move);
      position = move.to;
    }
    repertoire = addLine(repertoire, moves);
  }
  return repertoire;
}
