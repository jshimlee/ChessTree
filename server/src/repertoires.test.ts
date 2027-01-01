import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { SavedRepertoire } from '../../shared/api.ts';
import { RepertoireDatabase } from './repertoires.ts';

const repertoire = (id: string, changes: Partial<SavedRepertoire> = {}): SavedRepertoire => ({
  id,
  name: 'Italian',
  side: 'white',
  exported: false,
  moves: [{ from: 'a', to: 'b', uci: 'e2e4', san: 'e4' }],
  ...changes,
});

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'chesstree-'));
});
afterEach(() => rmSync(folder, { recursive: true }));

it('keeps repertoires after a restart', () => {
  const path = join(folder, 'data', 'repertoires.sqlite');
  const first = new RepertoireDatabase(path);
  first.save('1', repertoire('1'));
  first.close();

  const second = new RepertoireDatabase(path);
  expect(second.list()).toEqual([repertoire('1')]);
  second.close();
});

it('replaces a repertoire without changing the order', () => {
  const database = new RepertoireDatabase(':memory:');
  database.save('1', repertoire('1'));
  database.save('2', repertoire('2'));
  const changed = repertoire('1', { name: 'Scotch', side: 'black', exported: true, moves: [] });
  database.save('1', changed);
  expect(database.list()).toEqual([changed, repertoire('2')]);
  database.remove('1');
  expect(database.list()).toEqual([repertoire('2')]);
});

it.each([
  null,
  {},
  { ...repertoire('1'), side: 'green' },
  { ...repertoire('1'), moves: [{ from: 'a' }] },
])('refuses %o and keeps what was saved', (input) => {
  const database = new RepertoireDatabase(':memory:');
  database.save('1', repertoire('1'));
  expect(() => database.save('1', input)).toThrow('not a valid repertoire');
  expect(database.list()).toEqual([repertoire('1')]);
});
