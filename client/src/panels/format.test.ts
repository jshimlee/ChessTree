import { describe, expect, it } from 'vitest';
import { formatScore, numberMoves, percentages, shortScore, whiteShare } from './format.ts';

describe('formatScore', () => {
  it.each([
    [{ cp: 35 }, '+0.35'],
    [{ cp: -120 }, '-1.20'],
    [{ cp: 0 }, '0.00'],
    [{ mate: 3 }, '#3'],
    [{ mate: -2 }, '#-2'],
  ])('writes %o as %s', (score, text) => expect(formatScore(score)).toBe(text));
});

describe('evaluation bar', () => {
  it('writes scores without a side', () => {
    expect([{ cp: 35 }, { cp: -120 }, { mate: -2 }].map(shortScore)).toEqual(['0.3', '1.2', 'M2']);
  });

  it('fills evenly for both sides, and completely only for a mate', () => {
    expect(whiteShare({ cp: 0 })).toBe(50);
    expect(whiteShare({ cp: 150 }) + whiteShare({ cp: -150 })).toBeCloseTo(100);
    expect([{ cp: 5000 }, { cp: -5000 }].map(whiteShare)).toEqual([95, 5]);
    expect([{ mate: 3 }, { mate: -3 }].map(whiteShare)).toEqual([100, 0]);
  });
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
