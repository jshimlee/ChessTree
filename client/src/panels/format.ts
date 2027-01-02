import type { EngineScore, Speed } from '../../../shared/api.ts';

/** For example `+0.35`, `-1.20` or `#-3`, from White's point of view. */
export function formatScore(score: EngineScore): string {
  if ('mate' in score) return `#${score.mate}`;
  const pawns = (Math.abs(score.cp) / 100).toFixed(2);
  return score.cp > 0 ? `+${pawns}` : score.cp < 0 ? `-${pawns}` : pawns;
}

/** For the evaluation bar, which shows the side by color: `0.4` or `M3`. */
export function shortScore(score: EngineScore): string {
  return 'mate' in score ? `M${Math.abs(score.mate)}` : (Math.abs(score.cp) / 100).toFixed(1);
}

/**
 * How much of the evaluation bar is white, in percent. Uses Lichess's formula for
 * winning chances, so small advantages show and large ones level off. Only a mate
 * fills the bar.
 */
export function whiteShare(score: EngineScore): number {
  if ('mate' in score) return score.mate > 0 ? 100 : 0;
  return Math.min(95, Math.max(5, 100 / (1 + Math.exp(-0.00368208 * score.cp))));
}

/** Whether White is at least equal. */
export function favorsWhite(score: EngineScore): boolean {
  return ('mate' in score ? score.mate : score.cp) >= 0;
}

/** Adds move numbers to the moves that need one. `ply` is how many half-moves were played before the first. */
export function numberMoves(sans: readonly string[], ply: number): string[] {
  return sans.map((san, index) => {
    const number = Math.floor((ply + index) / 2) + 1;
    if ((ply + index) % 2 === 0) return `${number}. ${san}`;
    return index === 0 ? `${number}... ${san}` : san;
  });
}

/** Whole percentages that add up to exactly 100. */
export function percentages(counts: readonly number[]): number[] {
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (total === 0) return counts.map(() => 0);
  const exact = counts.map((count) => (count / total) * 100);
  const rounded = exact.map(Math.floor);
  const missing = 100 - rounded.reduce((sum, value) => sum + value, 0);
  const byRemainder = exact
    .map((value, index) => ({ index, remainder: value % 1 }))
    .sort((a, b) => b.remainder - a.remainder);
  for (const { index } of byRemainder.slice(0, missing)) rounded[index]! += 1;
  return rounded;
}

/** The noun must take a plain `s`. */
export const plural = (count: number, noun: string) =>
  `${count.toLocaleString('en-US')} ${noun}${count === 1 ? '' : 's'}`;

export const speedLabels: Record<Speed, string> = {
  bullet: 'Bullet',
  blitz: 'Blitz',
  rapid: 'Rapid',
  classical: 'Classical',
};
