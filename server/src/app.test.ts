import { expect, it, vi } from 'vitest';
import { buildApp } from './app.ts';
import { ServiceError } from './errors.ts';
import type { Services } from './services.ts';

const services = (overrides: Partial<Services>): Services => ({
  explore: async () => ({ opening: null, moves: [] }),
  evaluate: async () => ({ source: 'stockfish', depth: 1, lines: [] }),
  ...overrides,
});

it('returns results as JSON', async () => {
  const explore = vi.fn(services({}).explore);
  const response = await buildApp(services({ explore })).inject('/api/explorer?fen=a%20b');
  expect(response.json()).toEqual({ opening: null, moves: [] });
  expect(explore.mock.calls[0]![0]).toBe('a b');
});

it('passes on messages meant for the user', async () => {
  const app = buildApp(
    services({ explore: () => Promise.reject(new ServiceError('rate-limited', 'Wait.')) }),
  );
  const response = await app.inject('/api/explorer?fen=x');
  expect(response.statusCode).toBe(503);
  expect(response.json()).toEqual({ code: 'rate-limited', message: 'Wait.' });
});

it('hides the details of unexpected errors', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const app = buildApp(services({ evaluate: () => Promise.reject(new Error('secret')) }));
  const response = await app.inject('/api/engine?fen=x');
  expect(response.statusCode).toBe(500);
  expect(response.body).not.toContain('secret');
  expect(log).toHaveBeenCalled();
  log.mockRestore();
});
