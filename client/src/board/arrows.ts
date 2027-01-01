import { playMove } from '../core/position.ts';
import { movesFrom } from '../core/repertoire.ts';
import type { PositionKey, Repertoire } from '../core/types.ts';
import type { Arrow } from './PlayableBoard.tsx';

export const arrowKinds = ['repertoire', 'engine'] as const;
export type ArrowKind = (typeof arrowKinds)[number];

/**
 * The repertoire's moves and the engine's best move. With both shown, a best
 * move that is in the repertoire gets only the repertoire's arrow.
 */
export function arrowsFor(
  repertoire: Repertoire,
  position: PositionKey,
  bestSan: string | undefined,
  shown: readonly ArrowKind[],
): Arrow[] {
  const arrows: Arrow[] = shown.includes('repertoire')
    ? movesFrom(repertoire, position).map((move) => ({ move, color: 'paleBlue' }))
    : [];
  const best = shown.includes('engine') && bestSan ? playMove(position, bestSan) : undefined;
  if (best && !arrows.some(({ move }) => move.id === best.id)) {
    arrows.push({ move: best, color: 'paleGreen' });
  }
  return arrows;
}
