import { expect, it, vi } from 'vitest';
import { buildApp } from './app.ts';
import { ServiceError } from './errors.ts';
import type { Importer } from './importer.ts';
import { RepertoireDatabase } from './repertoires.ts';
import type { Services } from './services.ts';

const services = (overrides: Partial<Services>): Services => ({
  explore: async () => ({ opening: null, moves: [] }),
  evaluate: async () => ({ source: 'stockfish', depth: 1, lines: [] }),
  ...overrides,
});

const importer: Importer = {
  start: () => {
    throw new ServiceError('import-running', 'Busy.');
  },
  cancel() {},
  status: () => ({ games: 0, import: null }),
};

const repertoires = new RepertoireDatabase(':memory:');

it('returns results as JSON', async () => {
  const explore = vi.fn(services({}).explore);
  const response = await buildApp(services({ explore }), importer, repertoires).inject('/api/explorer?fen=a%20b');
  expect(response.json()).toEqual({ opening: null, moves: [] });
  expect(explore.mock.calls[0]![0]).toBe('a b');
});

it('passes on messages meant for the user', async () => {
  const app = buildApp(
    services({ explore: () => Promise.reject(new ServiceError('rate-limited', 'Wait.')) }),
    importer,
    repertoires,
  );
  const response = await app.inject('/api/explorer?fen=x');
  expect(response.statusCode).toBe(503);
  expect(response.json()).toEqual({ code: 'rate-limited', message: 'Wait.' });
});

it('hides the details of unexpected errors', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const app = buildApp(services({ evaluate: () => Promise.reject(new Error('secret')) }), importer, repertoires);
  const response = await app.inject('/api/engine?fen=x');
  expect(response.statusCode).toBe(500);
  expect(response.body).not.toContain('secret');
  expect(log).toHaveBeenCalled();
  log.mockRestore();
});

it('reports why an import cannot start', async () => {
  const response = await buildApp(services({}), importer, repertoires).inject({
    method: 'POST',
    url: '/api/chesscom/import',
    payload: {},
  });
  expect(response.statusCode).toBe(409);
  expect(response.json()).toEqual({ code: 'import-running', message: 'Busy.' });
});

it('saves, lists and deletes repertoires', async () => {
  const app = buildApp(services({}), importer, repertoires);
  const url = '/api/repertoires/1';
  // Larger than Fastify accepts by default.
  const moves = Array.from({ length: 20_000 }, () => ({ from: 'a', to: 'b', uci: 'e2e4', san: 'e4' }));
  const repertoire = { id: '1', name: 'Italian', side: 'white', exported: false, moves };
  expect((await app.inject({ method: 'PUT', url, payload: repertoire })).statusCode).toBe(200);
  expect((await app.inject('/api/repertoires')).json()).toEqual([repertoire]);

  const refused = await app.inject({ method: 'PUT', url, payload: {} });
  expect(refused.statusCode).toBe(400);
  expect(refused.json().code).toBe('bad-repertoire');

  expect((await app.inject({ method: 'DELETE', url })).statusCode).toBe(200);
  expect((await app.inject('/api/repertoires')).json()).toEqual([]);
});
