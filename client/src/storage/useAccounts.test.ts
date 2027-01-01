import { expect, it } from 'vitest';
import { onSites } from './useAccounts.ts';

it('leaves out the site that is turned off', () => {
  const both = { lichess: 'a', chesscom: 'b' };
  expect(onSites(both, ['lichess', 'chesscom'])).toEqual(both);
  expect(onSites(both, ['chesscom'])).toEqual({ lichess: '', chesscom: 'b' });
});

it('uses the only account whatever was chosen before', () => {
  const one = { lichess: 'a', chesscom: '' };
  expect(onSites(one, ['chesscom'])).toEqual(one);
});
