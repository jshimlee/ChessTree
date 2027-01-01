import { expect, it } from 'vitest';
import { START_KEY } from '../core/position.ts';
import { createRepertoire } from '../core/repertoire.ts';
import { withLines } from '../core/testing.ts';
import { type ArrowKind, arrowsFor } from './arrows.ts';

const repertoire = withLines(createRepertoire('Test', 'white'), 'e4', 'd4');

it.each<[ArrowKind[], string | undefined, string[]]>([
  [['repertoire', 'engine'], 'c4', ['e4 paleBlue', 'd4 paleBlue', 'c4 paleGreen']],
  [['repertoire', 'engine'], 'e4', ['e4 paleBlue', 'd4 paleBlue']],
  [['repertoire', 'engine'], undefined, ['e4 paleBlue', 'd4 paleBlue']],
  [['repertoire'], 'c4', ['e4 paleBlue', 'd4 paleBlue']],
  [['engine'], 'e4', ['e4 paleGreen']],
  [[], 'c4', []],
])('with %o on and %s best, shows %o', (shown, best, expected) => {
  const arrows = arrowsFor(repertoire, START_KEY, best, shown);
  expect(arrows.map(({ move, color }) => `${move.san} ${color}`)).toEqual(expected);
});
