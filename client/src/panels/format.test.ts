import { describe, expect, it } from 'vitest';
import { formatScore, numberMoves, percentages } from './format.ts';

describe('formatScore', () => {
  it.each([
    [{ cp: 35 }, '+0.35'],
    [{ cp: -120 }, '-1.20'],
    [{ cp: 0 }, '0.00'],
    [{ mate: 3 }, '#3'],
    [{ mate: -2 }, '#-2'],
  ])('writes %o as %s', (score, text) => expect(formatScore(score)).toBe(text));
});

describe('numberMoves', () => {
  it('numbers from either side to move', () => {
    expect(numberMoves(['e4', 'e5', 'Nf3'], 0)).toEqual(['1. e4', 'e5', '2. Nf3']);
    expect(numberMoves(['e5', 'Nf3'], 1)).toEqual(['1... e5', '2. Nf3']);
  });
});

describe('percentages', () => {
  it('always adds up to 100', () => {
    expect(percentages([1, 1, 1])).toEqual([34, 33, 33]);
    expect(percentages([996, 2, 2])).toEqual([100, 0, 0]);
    expect(percentages([0, 0, 0])).toEqual([0, 0, 0]);
  });
});
