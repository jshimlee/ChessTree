import { expect, it } from 'vitest';
import { buildApp } from './app.ts';

it('reports a missing Lichess token without failing', async () => {
  const response = await buildApp({ lichessToken: undefined }).inject('/api/health');
  expect(response.statusCode).toBe(200);
  expect(response.json()).toEqual({ ok: true, lichessTokenConfigured: false });
});

it('never exposes the token', async () => {
  const response = await buildApp({ lichessToken: 'secret' }).inject('/api/health');
  expect(response.json().lichessTokenConfigured).toBe(true);
  expect(response.body).not.toContain('secret');
});
